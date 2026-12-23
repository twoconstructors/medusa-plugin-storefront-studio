import type {
  Context,
  InferTypeOf,
  Logger,
  ModulesSdkTypes,
} from "@medusajs/framework/types"
import type { SqlEntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import {
  buildIdPrefixToEntityNameFromDmlObjects,
  EmitEvents,
  generateEntityId,
  InjectManager,
  InjectTransactionManager,
  lowerCaseFirst,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"
import {
  blockTypes,
  contentTypes,
  copySlug,
  type ContentError,
  type DraftBlock,
  type DraftContent,
  type StoredContent,
} from "../../definitions"
import { isStorableText } from "../../definitions/storable-text"
import {
  toDraft,
  toDraftSummary,
  toEntry,
  toVersion,
  toVersionSummary,
  type Draft,
  type DraftSummary,
  type EntryRow,
  type EntryWith,
  type Version,
  type VersionRow,
  type VersionSummary,
} from "./entries"
import {
  InvalidContentError,
  RevisionConflictError,
  SALES_CHANNEL_REQUIRED,
} from "./errors"
import {
  liveModels,
  NOT_LIVE,
  toChannelIds,
  toLiveEntry,
  toLiveRows,
  type LiveEntry,
  type LiveRow,
  type LiveRows,
  type LiveState,
  type PreviousLive,
} from "./live"
import * as models from "./models"

/** What a save replaced, so that the save can be undone. */
export type PreviousDraft = {
  entry_id: string
  /** The revision the save made. */
  saved_revision: number
  content: StoredContent
  updated_by: string | null
}

type InternalService<Row extends object = object> =
  ModulesSdkTypes.IMedusaInternalService<Row>

type Dependencies = {
  logger: Logger
  baseRepository: { serialize<Result>(data: unknown): Promise<Result> }
  storefrontStudioEntryService: InternalService<EntryRow>
  storefrontStudioEntryVersionService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioEntryVersion>
  >
}

/** The largest number that the column can hold. */
const MAX_INTEGER = 2 ** 31 - 1

/** The names of the models whose rows belong to an entry. */
const ownedModels = Object.values(models)
  .filter((model) => "entry_id" in model.parse().schema)
  .map((model) => model.name)

const idPrefixes = new Map(
  Object.entries(
    buildIdPrefixToEntityNameFromDmlObjects(Object.values(models))
  ).map(([prefix, model]) => [model, prefix])
)

/*
 * Inside a transaction, rows are written with the internal services. A
 * generated method emits all events collected so far when it returns, which is
 * before the commit; the public method's `@EmitEvents()` emits them after it.
 */
export default class StorefrontStudioService extends MedusaService({
  ...models,
}) {
  protected readonly logger_: Logger
  protected readonly repository_: Dependencies["baseRepository"]
  protected readonly entries_: Dependencies["storefrontStudioEntryService"]

  /** Its `upsert` replaces `content` whole; a generated update merges it. */
  protected readonly versions_: Dependencies["storefrontStudioEntryVersionService"]

  /** The services of every table that carries `entry_id`. */
  protected readonly owned_: InternalService[]

  /** The services of the live tables but the entry's own, by the model's name. */
  protected readonly live_: Map<string, InternalService<LiveRow>>

  constructor(container: Dependencies & Record<string, unknown>) {
    super(...arguments)
    this.logger_ = container.logger
    this.repository_ = container.baseRepository
    this.entries_ = container.storefrontStudioEntryService
    this.versions_ = container.storefrontStudioEntryVersionService
    const serviceOf = (model: string) =>
      container[`${lowerCaseFirst(model)}Service`]
    this.owned_ = ownedModels.map((name) => serviceOf(name) as InternalService)
    this.live_ = new Map(
      liveModels.map((name) => [
        name,
        serviceOf(name) as InternalService<LiveRow>,
      ])
    )
  }

  /** Creates an entry that is not live. Its content must have been checked. */
  @InjectManager()
  @EmitEvents()
  async createEntry(
    input: { type: string; content: DraftContent; user_id: string | null },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<EntryWith<Draft>> {
    const { entry, version } = await this.createEntry_(input, sharedContext)
    return toEntry(entry, toDraft(version), undefined)
  }

  @InjectTransactionManager()
  protected async createEntry_(
    input: { type: string; content: DraftContent; user_id: string | null },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryRow; version: VersionRow }> {
    // There is no earlier draft that an id could come from.
    refuseBlockIds(input.content.blocks, () => true)
    const content = withBlockIds(input.content)
    const entry = await this.entries_.create(
      { type: input.type },
      sharedContext
    )
    const version = await this.versions_.upsert(
      {
        entry_id: entry.id,
        status: "draft",
        revision: 1,
        title: content.title,
        slug: content.slug,
        content,
        created_by: input.user_id,
        updated_by: input.user_id,
      },
      sharedContext
    )
    return { entry, version }
  }

  /** Undoes `createEntry`. */
  @InjectManager()
  @EmitEvents()
  async removeCreatedEntry(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.deleteEntryRows_(id, sharedContext)
  }

  /**
   * Deletes an entry for good, with its history. `slug` is the address it had
   * when it was live.
   */
  @InjectManager()
  @EmitEvents()
  async deleteEntry(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ type: string; slug: string | null }> {
    const deleted = await this.deleteEntryRows_(id, sharedContext)
    if (!deleted) {
      throw notFound(id)
    }
    return { type: deleted.type, slug: deleted.slug }
  }

  /**
   * Deletes the entry and its rows in every table, under the locks of the entry
   * and its live address. Returns the entry's row, if there was one.
   */
  @InjectTransactionManager()
  protected async deleteEntryRows_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<EntryRow | undefined> {
    const entry = await this.lockEntry_(id, sharedContext)
    if (!entry) {
      return undefined
    }
    await lockSlugs(entry.type, [entry.slug], sharedContext)
    for (const service of this.owned_) {
      await service.delete({ entry_id: id }, sharedContext)
    }
    await this.entries_.delete(id, sharedContext)
    return entry
  }

  /**
   * Makes the draft live and adds it to the history, if `revision` is still its
   * revision. `content` must be the draft's, checked for publishing.
   */
  @InjectManager()
  @EmitEvents()
  async publishEntry(
    input: {
      id: string
      revision: number
      content: DraftContent
      user_id: string | null
    },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousLive }> {
    const { row, draft, version, live } = await this.publishEntry_(
      input,
      sharedContext
    )
    return {
      entry: toEntry(row, toDraft(draft), draft.revision),
      previous: {
        entry_id: input.id,
        // Set by the commit.
        changed_at: row.updated_at,
        version_id: version.id,
        live,
      },
    }
  }

  @InjectTransactionManager()
  protected async publishEntry_(
    input: {
      id: string
      revision: number
      content: DraftContent
      user_id: string | null
    },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    row: EntryRow
    draft: VersionRow
    version: VersionRow
    live: LiveState
  }> {
    const { id, revision, content, user_id } = input
    const entry = await this.lockEntry_(id, sharedContext)
    const draft = entry && (await this.lockDraft_(id, sharedContext))
    if (!entry || !draft) {
      throw notFound(id)
    }
    if (draft.revision !== revision) {
      throw new RevisionConflictError(toDraftSummary(draft), "published")
    }

    await lockSlugs(entry.type, [entry.slug, content.slug], sharedContext)
    const { slug, sales_channel_ids } = content
    const errors = await this.checkSlug(
      { id, type: entry.type, slug, sales_channel_ids },
      sharedContext
    )
    if (errors.length > 0) {
      throw new InvalidContentError(errors)
    }

    const live = await this.readLive_(entry, sharedContext)
    const last = await lastVersion(id, sharedContext)
    const publishedAt = new Date()
    const version = await this.versions_.upsert(
      {
        entry_id: id,
        status: "published",
        number: (last?.number ?? 0) + 1,
        revision,
        title: content.title,
        slug: content.slug,
        content,
        created_by: user_id,
        updated_by: user_id,
        created_at: publishedAt,
      },
      sharedContext
    )
    const row = await this.writeLive_(
      id,
      live.rows,
      {
        title: content.title,
        slug: content.slug,
        published_at: publishedAt,
        all_channels: sales_channel_ids === null,
        rows: toLiveRows(entry, content, live.rows),
      },
      sharedContext
    )
    return { row, draft, version, live }
  }

  /**
   * Takes an entry offline and frees its address. The draft and the history
   * stay. `previous` is `null` when the entry was not live.
   */
  @InjectManager()
  @EmitEvents()
  async unpublishEntry(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousLive | null }> {
    const { row, draft, live } = await this.unpublishEntry_(id, sharedContext)
    return {
      // Nothing is read after the commit: a failure there could not be undone.
      entry: toEntry(row, toDraft(draft), undefined),
      previous: live && {
        entry_id: id,
        changed_at: row.updated_at,
        version_id: null,
        live,
      },
    }
  }

  @InjectTransactionManager()
  protected async unpublishEntry_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ row: EntryRow; draft: VersionRow; live: LiveState | null }> {
    const entry = await this.lockEntry_(id, sharedContext)
    const draft = entry && (await this.lockDraft_(id, sharedContext))
    if (!entry || !draft) {
      throw notFound(id)
    }
    if (entry.published_at === null) {
      // Marks the row, so that the undo of an earlier unpublish sees that
      // someone else wants the entry offline too.
      const row = await this.entries_.update(
        { id, updated_at: new Date() },
        sharedContext
      )
      return { row, draft, live: null }
    }
    await lockSlugs(entry.type, [entry.slug], sharedContext)
    const live = await this.readLive_(entry, sharedContext)
    const row = await this.writeLive_(id, live.rows, NOT_LIVE, sharedContext)
    return { row, draft, live }
  }

  /**
   * Undoes `publishEntry` or `unpublishEntry`, unless the entry was published,
   * unpublished or deleted since. When another entry took the old address in
   * between, in one of the old channels, this one ends up offline: two live
   * entries that share a channel never share an address.
   * What it puts back is what the change found, also when that was itself the
   * work of a publish that has failed since.
   */
  @InjectManager()
  @EmitEvents()
  async undoLiveChange(
    previous: PreviousLive,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.undoLiveChange_(previous, sharedContext)
  }

  @InjectTransactionManager()
  protected async undoLiveChange_(
    { entry_id: id, changed_at, version_id, live }: PreviousLive,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const entry = await this.lockEntry_(id, sharedContext)
    // Every publish, unpublish and undo writes the entry's row.
    if (
      !entry ||
      new Date(entry.updated_at).getTime() !== new Date(changed_at).getTime()
    ) {
      return
    }

    await lockSlugs(entry.type, [entry.slug, live.slug], sharedContext)
    const taken = await this.checkSlug(
      {
        id,
        type: entry.type,
        slug: live.slug ?? "",
        sales_channel_ids: toChannelIds(live),
      },
      sharedContext
    )
    if (taken.length > 0) {
      this.logger_.warn(
        `The entry "${id}" is offline: undoing a change needed its address "${live.slug}", which another entry has now in one of its sales channels.`
      )
    }
    const current = await this.readLive_(entry, sharedContext)
    await this.writeLive_(
      id,
      current.rows,
      taken.length > 0 ? NOT_LIVE : live,
      sharedContext
    )
    if (version_id !== null) {
      await this.versions_.delete(version_id, sharedContext)
    }
  }

  /**
   * What is live of an entry. Before a write, the entry must be locked; to only
   * read it, one snapshot is enough.
   */
  @InjectTransactionManager()
  protected async readLive_(
    entry: EntryRow,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveState> {
    const rows: LiveRows = {}
    for (const [model, service] of this.live_) {
      const found = await service.list(
        { entry_id: entry.id },
        {},
        sharedContext
      )
      // A copy, because the write that follows changes the rows it finds.
      const copies = await this.repository_.serialize<LiveRow[]>(found)
      rows[model] = copies.map(
        ({ updated_at: _updated, deleted_at: _deleted, ...row }) => row
      )
    }
    const { title, slug, published_at, all_channels } = entry
    return { title, slug, published_at, all_channels, rows }
  }

  /**
   * Replaces what is live of a locked entry: updates the rows whose ids stay,
   * adds the new ones and deletes the rest.
   */
  @InjectTransactionManager()
  protected async writeLive_(
    id: string,
    current: LiveRows,
    next: LiveState,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<EntryRow> {
    for (const [model, service] of this.live_) {
      const rows = (next.rows[model] ?? []).map((row) => toRowData(row))
      const kept = new Set(rows.map((row) => row.id))
      const removed = (current[model] ?? []).flatMap((row) =>
        row.id !== undefined && !kept.has(row.id) ? [row.id] : []
      )
      await service.delete(removed, sharedContext)
      await service.upsert(rows, sharedContext)
    }
    return await this.entries_.update(
      {
        id,
        title: next.title,
        slug: next.slug,
        published_at: next.published_at && new Date(next.published_at),
        all_channels: next.all_channels,
      },
      sharedContext
    )
  }

  /**
   * Replaces the draft whole, if `revision` is still its revision. The content
   * must have been checked.
   */
  @InjectManager()
  @EmitEvents()
  async saveDraft(
    input: {
      id: string
      revision: number
      content: DraftContent
      user_id: string | null
    },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousDraft }> {
    const { entry, publishedRevision, version, previous } =
      await this.saveDraft_(input, sharedContext)
    // Nothing is read after the commit: a failure there could not be undone.
    return {
      entry: toEntry(entry, toDraft(version), publishedRevision),
      previous,
    }
  }

  @InjectTransactionManager()
  protected async saveDraft_(
    input: {
      id: string
      revision: number
      content: DraftContent
      user_id: string | null
    },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    entry: EntryRow
    publishedRevision: number | undefined
    version: VersionRow
    previous: PreviousDraft
  }> {
    const draft = await this.lockDraft_(input.id, sharedContext)
    const entry = await findEntry(this, input.id, sharedContext)
    if (!draft || !entry) {
      throw notFound(input.id)
    }
    if (draft.revision !== input.revision) {
      throw new RevisionConflictError(toDraftSummary(draft))
    }

    await this.checkBlockIds_(
      input.id,
      input.content.blocks,
      draft.content.blocks,
      sharedContext
    )
    const published = await publishedRevisions([input.id], sharedContext)
    const content = withBlockIds(input.content)
    const revision = draft.revision + 1
    const version = await this.versions_.upsert(
      {
        id: draft.id,
        revision,
        title: content.title,
        slug: content.slug,
        content,
        updated_by: input.user_id,
      },
      sharedContext
    )
    return {
      entry,
      publishedRevision: published.get(input.id),
      version,
      previous: {
        entry_id: input.id,
        saved_revision: revision,
        content: draft.content,
        updated_by: draft.updated_by,
      },
    }
  }

  /**
   * Undoes `saveDraft`, unless the draft was saved again or deleted since. The
   * old content gets a new revision: someone may have read the undone one, and
   * a number that came back would let them overwrite a later save.
   */
  @InjectManager()
  @EmitEvents()
  async undoSaveDraft(
    previous: PreviousDraft,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.undoSaveDraft_(previous, sharedContext)
  }

  @InjectTransactionManager()
  protected async undoSaveDraft_(
    previous: PreviousDraft,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const draft = await this.lockDraft_(previous.entry_id, sharedContext)
    if (draft?.revision !== previous.saved_revision) {
      return
    }
    await this.versions_.upsert(
      {
        id: draft.id,
        revision: previous.saved_revision + 1,
        title: previous.content.title,
        slug: previous.content.slug,
        content: previous.content,
        updated_by: previous.updated_by,
      },
      sharedContext
    )
  }

  /** An entry with its whole draft. */
  @InjectManager()
  async retrieveEntry(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<EntryWith<Draft>> {
    const entry = await findEntry(this, id, sharedContext)
    if (!entry) {
      throw notFound(id)
    }
    const [version] = await this.listStorefrontStudioEntryVersions(
      { entry_id: id, status: "draft" },
      {},
      sharedContext
    )
    if (!version) {
      throw notFound(id)
    }
    const published = await publishedRevisions([id], sharedContext)
    return toEntry(entry, toDraft(version), published.get(id))
  }

  /**
   * A page of an entry's published versions without their content, the newest
   * first, and the number of versions on all pages.
   */
  @InjectManager()
  async listVersions(
    entryId: string,
    page: { offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ versions: VersionSummary[]; count: number }> {
    if (!(await findEntry(this, entryId, sharedContext))) {
      throw notFound(entryId)
    }
    const [versions, count] =
      await this.listAndCountStorefrontStudioEntryVersions(
        { entry_id: entryId, status: "published" },
        {
          select: [
            "number",
            "revision",
            "title",
            "slug",
            "created_at",
            "created_by",
          ],
          order: { number: "DESC" },
          skip: page.offset,
          take: page.limit,
        },
        sharedContext
      )
    return { versions: versions.map(toVersionSummary), count }
  }

  /** A published version with its content, as it was when it was published. */
  @InjectManager()
  async retrieveVersion(
    entryId: string,
    number: number,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Version> {
    if (!(await findEntry(this, entryId, sharedContext))) {
      throw notFound(entryId)
    }
    const [version] =
      Number.isInteger(number) && number > 0 && number <= MAX_INTEGER
        ? await this.listStorefrontStudioEntryVersions(
            { entry_id: entryId, status: "published", number },
            {},
            sharedContext
          )
        : []
    if (!version) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `The entry "${entryId}" has no version with this number.`
      )
    }
    return toVersion(version)
  }

  /**
   * A page of entries without the content of their drafts, the last saved
   * first, and the number of entries on all pages. `q` is looked for in the
   * draft's title and slug.
   */
  @InjectManager()
  async listEntries(
    filters: { type?: string; q?: string },
    page: { offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entries: EntryWith<DraftSummary>[]; count: number }> {
    const conditions = ["v.status = 'draft'", "v.deleted_at is null"]
    const values: string[] = []
    if (filters.type) {
      conditions.push("e.type = ?")
      values.push(filters.type)
    }
    if (filters.q) {
      const pattern = `%${filters.q.replace(/[\\%_]/g, "\\$&")}%`
      conditions.push("(v.title ilike ? or v.slug ilike ?)")
      values.push(pattern, pattern)
    }
    const from = `from storefront_studio_entry_version v
      join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
      where ${conditions.join(" and ")}`

    const [{ count }] = await read<{ count: string }>(
      `select count(*) as count ${from}`,
      values,
      sharedContext
    )
    const rows = await read<{ id: string }>(
      `select e.id ${from} order by v.updated_at desc, v.id desc limit ? offset ?`,
      [...values, page.limit, page.offset],
      sharedContext
    )

    const ids = rows.map(({ id }) => id)
    const entries = await this.listStorefrontStudioEntries(
      { id: ids },
      {},
      sharedContext
    )
    const drafts = await this.listStorefrontStudioEntryVersions(
      { entry_id: ids, status: "draft" },
      {
        select: [
          "entry_id",
          "revision",
          "title",
          "slug",
          "updated_at",
          "updated_by",
        ],
      },
      sharedContext
    )
    const published = await publishedRevisions(ids, sharedContext)

    const entryById = new Map(entries.map((entry) => [entry.id, entry]))
    const draftById = new Map(drafts.map((draft) => [draft.entry_id, draft]))
    return {
      count: Number(count),
      entries: ids.flatMap((id) => {
        const entry = entryById.get(id)
        const draft = draftById.get(id)
        // One deleted since the first query is left out.
        return entry && draft
          ? [toEntry(entry, toDraftSummary(draft), published.get(id))]
          : []
      }),
    }
  }

  /**
   * The entry of a type that is live at an address in one of the channels, with
   * all its live rows. Refused when the channels have more than one there.
   */
  @InjectManager()
  async findLiveEntry(
    type: string,
    slug: string,
    channelIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    return await this.findLiveEntry_(
      type,
      slug,
      channelIds,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async findLiveEntry_(
    type: string,
    slug: string,
    channelIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    // PostgreSQL would fail on them, and no entry can have them.
    if (!isStorableText(type) || !isStorableText(slug)) {
      return undefined
    }
    const found = await read<{ id: string }>(
      `select e.id from storefront_studio_entry e
       where e.type = ? and e.slug = ? and e.deleted_at is null
         and ${isInChannels(channelIds)}
       limit 2`,
      [type, slug, ...channelIds],
      sharedContext
    )
    if (found.length > 1) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Several sales channels of the publishable key have content at this address. Name one of them in `sales_channel_id`.",
        SALES_CHANNEL_REQUIRED
      )
    }
    const entry =
      found[0] && (await findEntry(this, found[0].id, sharedContext))
    if (!entry) {
      return undefined
    }
    const { rows } = await this.readLive_(entry, sharedContext)
    return toLiveEntry(entry, rows)
  }

  /**
   * A page of a type's entries that are live in one of the channels, each once
   * and without its blocks, the last published first, and their number on all
   * pages.
   */
  @InjectManager()
  async listLiveEntries(
    type: string,
    channelIds: string[],
    page: { offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entries: LiveEntry[]; count: number }> {
    return await this.listLiveEntries_(
      type,
      channelIds,
      page,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async listLiveEntries_(
    type: string,
    channelIds: string[],
    page: { offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entries: LiveEntry[]; count: number }> {
    const model = contentTypes.get(type)?.model ?? ""
    const service = this.live_.get(model)
    if (!service) {
      return { entries: [], count: 0 }
    }
    const from = `from storefront_studio_entry e
      where e.type = ? and e.slug is not null and e.deleted_at is null
        and ${isInChannels(channelIds)}`
    const values = [type, ...channelIds]
    const [{ count }] = await read<{ count: string }>(
      `select count(*) as count ${from}`,
      values,
      sharedContext
    )
    const found = await read<{ id: string }>(
      `select e.id ${from} order by e.published_at desc, e.id desc limit ? offset ?`,
      [...values, page.limit, page.offset],
      sharedContext
    )

    const ids = found.map(({ id }) => id)
    const entries = await this.listStorefrontStudioEntries(
      { id: ids },
      {},
      sharedContext
    )
    const rows = await service.list({ entry_id: ids }, {}, sharedContext)
    const entryById = new Map(entries.map((entry) => [entry.id, entry]))
    const rowByEntry = new Map(rows.map((row) => [row.entry_id, row]))
    return {
      count: Number(count),
      entries: ids.flatMap((id) => {
        const entry = entryById.get(id)
        const row = rowByEntry.get(id)
        return (
          (entry && toLiveEntry(entry, { [model]: row ? [row] : [] })) ?? []
        )
      }),
    }
  }

  /** The content of a new entry that copies this one's draft. */
  @InjectManager()
  async copyContent(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ type: string; content: DraftContent }> {
    const { type, draft } = await this.retrieveEntry(id, sharedContext)
    const taken = await read<{ slug: string }>(
      `select v.slug from storefront_studio_entry_version v
         join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
         where v.status = 'draft' and v.deleted_at is null
           and e.type = ? and v.slug like '%-copy%'
       union
       select slug from storefront_studio_entry
         where type = ? and slug like '%-copy%' and deleted_at is null`,
      [type, type],
      sharedContext
    )
    return {
      type,
      content: {
        title:
          draft.title === "" || draft.title.endsWith(" (copy)")
            ? draft.title
            : `${draft.title} (copy)`,
        slug: copySlug(draft.slug, new Set(taken.map(({ slug }) => slug))),
        sales_channel_ids: draft.sales_channel_ids,
        fields: draft.fields,
        blocks: draft.blocks.map(({ type, locales, fields }) => ({
          type,
          locales,
          fields,
        })),
      },
    }
  }

  /**
   * Whether publishing would be refused because another live entry has the slug
   * in one of the channels. One in all channels shares every channel, so it
   * counts also for a draft that has none yet.
   */
  @InjectManager()
  async checkSlug(
    entry: { id: string; type: string } & Pick<
      DraftContent,
      "slug" | "sales_channel_ids"
    >,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ContentError[]> {
    const { id, type, slug, sales_channel_ids: channels } = entry
    if (slug === "") {
      return []
    }
    const others = await read<{ id: string }>(
      `select e.id from storefront_studio_entry e
       where e.type = ? and e.slug = ? and e.id <> ? and e.deleted_at is null
       ${channels ? `and ${isInChannels(channels)}` : ""}
       limit 1`,
      [type, slug, id, ...(channels ?? [])],
      sharedContext
    )
    return others.length > 0
      ? [
          {
            path: "slug",
            code: "slug_in_use",
            message: `The address "${entry.slug}" is already in use.`,
          },
        ]
      : []
  }

  /**
   * The entry, which nobody else can publish, unpublish or delete until the
   * transaction ends. Always taken before the draft's lock and the slugs'.
   */
  @InjectTransactionManager()
  protected async lockEntry_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<EntryRow | undefined> {
    if (isStorableText(id)) {
      await read(
        "select id from storefront_studio_entry where id = ? and deleted_at is null for update",
        [id],
        sharedContext
      )
    }
    // Read after the lock, so this is what the last change left.
    return await findEntry(this, id, sharedContext)
  }

  /** The draft, which nobody else can change until the transaction ends. */
  @InjectTransactionManager()
  protected async lockDraft_(
    entryId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<VersionRow | undefined> {
    await read(
      `select id from storefront_studio_entry_version
       where entry_id = ? and status = 'draft' and deleted_at is null
       for update`,
      [entryId],
      sharedContext
    )
    // Read after the lock, so this is what the last save left.
    const [draft] = await this.listStorefrontStudioEntryVersions(
      { entry_id: entryId, status: "draft" },
      {},
      sharedContext
    )
    return draft
  }

  /**
   * Refuses an id that cannot be the id of the block's live row: one without the
   * prefix of its type's table, or one of another entry's block. An id that is
   * not in the stored draft may be one that an undo brings back.
   */
  @InjectTransactionManager()
  protected async checkBlockIds_(
    entryId: string,
    blocks: DraftBlock[],
    stored: DraftBlock[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    refuseBlockIds(blocks, (id, type) => !id.startsWith(`${idPrefixOf(type)}_`))

    const known = new Set(stored.map(({ id }) => id))
    const added = blocks.flatMap(({ id }) =>
      id === undefined || known.has(id) ? [] : [id]
    )
    if (added.length === 0) {
      return
    }
    // Two entries that add one id at once must not both find it free.
    await lockKeys(
      added.map((id) => `storefront_studio_block:${id}`),
      sharedContext
    )
    const places = added.map(() => "?").join(", ")
    const taken = await read<{ id: string }>(
      `select distinct block->>'id' as id
       from storefront_studio_entry_version v,
         jsonb_array_elements(v.content->'blocks') block
       where v.entry_id <> ? and v.deleted_at is null
         and block->>'id' in (${places})`,
      [entryId, ...added],
      sharedContext
    )
    if (taken.length > 0) {
      throw new InvalidContentError(
        taken.map(({ id }) => ({
          path: `blocks.${id}.id`,
          code: "duplicate_id",
          message: "A block of another entry has this id.",
        }))
      )
    }
  }
}

/** As in the content check, a refused id is not in the path: its position is. */
function refuseBlockIds(
  blocks: DraftBlock[],
  isRefused: (id: string, type: string) => boolean
): void {
  const errors = blocks.flatMap(({ id, type }, index): ContentError[] =>
    id !== undefined && isRefused(id, type)
      ? [
          {
            path: `blocks.${index}.id`,
            code: "invalid_id",
            message:
              "This block cannot have this id. Leave the id out to add a block.",
          },
        ]
      : []
  )
  if (errors.length > 0) {
    throw new InvalidContentError(errors)
  }
}

/** Gives each new block an id with its table's prefix, for its live row. */
function withBlockIds(content: DraftContent): DraftContent {
  return {
    ...content,
    blocks: content.blocks.map((block) => ({
      ...block,
      id: block.id ?? generateEntityId(undefined, idPrefixOf(block.type)),
    })),
  }
}

function idPrefixOf(type: string): string {
  const prefix = idPrefixes.get(blockTypes.get(type)?.model ?? "")
  if (!prefix) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The block type "${type}" has no table with an id prefix.`
    )
  }
  return prefix
}

/**
 * For a transaction whose queries all see one moment. By default each sees what
 * is committed when it starts, so a publish in between would give a visitor the
 * old title with the new blocks.
 */
function inOneSnapshot(sharedContext: Context): Context {
  return { ...sharedContext, isolationLevel: "repeatable read" }
}

/** The draft revision that each entry's last published version came from. */
async function publishedRevisions(
  entryIds: string[],
  sharedContext: Context
): Promise<Map<string, number>> {
  if (entryIds.length === 0) {
    return new Map()
  }
  const rows = await read<{ entry_id: string; revision: number }>(
    `select distinct on (entry_id) entry_id, revision
     from storefront_studio_entry_version
     where status = 'published' and deleted_at is null
       and entry_id in (${entryIds.map(() => "?").join(", ")})
     order by entry_id, number desc`,
    entryIds,
    sharedContext
  )
  return new Map(rows.map(({ entry_id, revision }) => [entry_id, revision]))
}

async function findEntry(
  service: StorefrontStudioService,
  id: string,
  sharedContext: Context
): Promise<EntryRow | undefined> {
  // PostgreSQL would fail on it, and no entry can have it.
  if (!isStorableText(id)) {
    return undefined
  }
  const [entry] = await service.listStorefrontStudioEntries(
    { id },
    {},
    sharedContext
  )
  return entry
}

/** The newest version in an entry's history. */
async function lastVersion(
  entryId: string,
  sharedContext: Context
): Promise<{ id: string; number: number } | undefined> {
  const [version] = await read<{ id: string; number: number }>(
    `select id, number from storefront_studio_entry_version
     where entry_id = ? and status = 'published' and deleted_at is null
     order by number desc limit 1`,
    [entryId],
    sharedContext
  )
  return version
}

/** Makes others wait who are about to take or free one of these addresses. */
async function lockSlugs(
  type: string,
  slugs: (string | null)[],
  sharedContext: Context
): Promise<void> {
  await lockKeys(
    slugs.flatMap((slug) =>
      slug ? [`storefront_studio_slug:${type}:${slug}`] : []
    ),
    sharedContext
  )
}

/**
 * Locks the keys until the transaction ends, on all servers. They are taken in
 * sorted order, so that two transactions never wait for each other.
 */
async function lockKeys(
  keys: string[],
  sharedContext: Context
): Promise<void> {
  const sorted = [...new Set(keys)].sort()
  if (sorted.length > 0) {
    await read(
      `select pg_advisory_xact_lock(hashtextextended(key, 0))
       from unnest(${textArray(sorted)}) as keys(key)`,
      sorted,
      sharedContext
    )
  }
}

/**
 * The condition in SQL that the entry `e` is live in one of the channels, with a
 * place for each of their ids.
 */
function isInChannels(channelIds: string[]): string {
  return `(e.all_channels or exists (
    select 1 from storefront_studio_entry_channel c
    where c.entry_id = e.id and c.deleted_at is null
      and c.sales_channel_id = any(${textArray(channelIds)})
  ))`
}

/** A list in SQL, also an empty one, with a place for each of its texts. */
function textArray(texts: string[]): string {
  return `array[${texts.map(() => "?").join(", ")}]::text[]`
}

/** A workflow turns the dates of what it undoes into texts. */
function toRowData({ created_at, ...row }: LiveRow): LiveRow {
  return created_at === undefined
    ? row
    : { ...row, created_at: new Date(created_at as string | Date) }
}

/** For reading and locking only: raw SQL would not emit Medusa's events. */
async function read<Row>(
  sql: string,
  values: (string | number)[],
  sharedContext: Context
): Promise<Row[]> {
  const manager = (sharedContext.transactionManager ??
    sharedContext.manager) as SqlEntityManager
  return await manager.execute(sql, values)
}

function notFound(id: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    `There is no entry with the id "${id}".`
  )
}
