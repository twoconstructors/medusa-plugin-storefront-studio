import type {
  Context,
  InferTypeOf,
  ModulesSdkTypes,
} from "@medusajs/framework/types"
import type { SqlEntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import {
  buildIdPrefixToEntityNameFromDmlObjects,
  EmitEvents,
  generateEntityId,
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"
import {
  blockTypes,
  copySlug,
  type ContentError,
  type DraftBlock,
  type DraftContent,
} from "../../definitions"
import {
  toDraft,
  toDraftSummary,
  toEntry,
  type Draft,
  type DraftSummary,
  type EntryRow,
  type EntryWith,
  type VersionRow,
} from "./entries"
import { InvalidContentError, RevisionConflictError } from "./errors"
import * as models from "./models"

/** What a save replaced, so that the save can be undone. */
export type PreviousDraft = {
  entry_id: string
  /** The revision the save made. */
  saved_revision: number
  revision: number
  content: DraftContent
  updated_by: string | null
}

type Dependencies = {
  storefrontStudioEntryVersionService: ModulesSdkTypes.IMedusaInternalService<
    InferTypeOf<typeof models.StorefrontStudioEntryVersion>
  >
}

const idPrefixes = new Map(
  Object.entries(
    buildIdPrefixToEntityNameFromDmlObjects(Object.values(models))
  ).map(([prefix, model]) => [model, prefix])
)

export default class StorefrontStudioService extends MedusaService({
  ...models,
}) {
  /** Its `upsert` replaces `content` whole; a generated update merges it. */
  protected readonly versions_: Dependencies["storefrontStudioEntryVersionService"]

  constructor({ storefrontStudioEntryVersionService }: Dependencies) {
    super(...arguments)
    this.versions_ = storefrontStudioEntryVersionService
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
    const entry = await this.createStorefrontStudioEntries(
      { type: input.type },
      sharedContext
    )
    const content = await this.withBlockIds_(
      entry.id,
      input.content,
      [],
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
    await this.removeCreatedEntry_(id, sharedContext)
  }

  @InjectTransactionManager()
  protected async removeCreatedEntry_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.deleteStorefrontStudioEntryVersions(
      { entry_id: id },
      sharedContext
    )
    await this.deleteStorefrontStudioEntries(id, sharedContext)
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
    const { version, previous } = await this.saveDraft_(input, sharedContext)
    const entry = await this.retrieveStorefrontStudioEntry(
      input.id,
      {},
      sharedContext
    )
    const published = await publishedRevisions([input.id], sharedContext)
    return {
      entry: toEntry(entry, toDraft(version), published.get(input.id)),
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
  ): Promise<{ version: VersionRow; previous: PreviousDraft }> {
    const draft = await this.lockDraft_(input.id, sharedContext)
    if (draft.revision !== input.revision) {
      throw new RevisionConflictError(toDraftSummary(draft))
    }

    const content = await this.withBlockIds_(
      input.id,
      input.content,
      draft.content.blocks,
      sharedContext
    )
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
      version,
      previous: {
        entry_id: input.id,
        saved_revision: revision,
        revision: draft.revision,
        content: draft.content,
        updated_by: draft.updated_by,
      },
    }
  }

  /** Undoes `saveDraft`, unless the draft was saved again since. */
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
    if (draft.revision !== previous.saved_revision) {
      return
    }
    await this.versions_.upsert(
      {
        id: draft.id,
        revision: previous.revision,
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
    const [entry] = await this.listStorefrontStudioEntries(
      { id },
      {},
      sharedContext
    )
    const [version] = await this.listStorefrontStudioEntryVersions(
      { entry_id: id, status: "draft" },
      {},
      sharedContext
    )
    if (!entry || !version) {
      throw notFound(id)
    }
    const published = await publishedRevisions([id], sharedContext)
    return toEntry(entry, toDraft(version), published.get(id))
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
        fields: draft.fields,
        blocks: draft.blocks.map(({ type, locales, fields }) => ({
          type,
          locales,
          fields,
        })),
      },
    }
  }

  /** Whether publishing would be refused because another live entry has the slug. */
  @InjectManager()
  async checkSlug(
    entry: { id: string; type: string; slug: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ContentError[]> {
    if (entry.slug === "") {
      return []
    }
    const [other] = await this.listStorefrontStudioEntries(
      { type: entry.type, slug: entry.slug, id: { $ne: entry.id } },
      { select: ["id"], take: 1 },
      sharedContext
    )
    return other
      ? [
          {
            path: "slug",
            code: "slug_in_use",
            message: `The address "${entry.slug}" is already in use.`,
          },
        ]
      : []
  }

  /** The draft, which nobody else can change until the transaction ends. */
  @InjectTransactionManager()
  protected async lockDraft_(
    entryId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<VersionRow> {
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
    if (!draft) {
      throw notFound(entryId)
    }
    return draft
  }

  /**
   * Gives each new block an id. An id that is not in the stored draft may be one
   * that an undo brings back, but not one of another entry's block: a block's id
   * is that of its live row.
   */
  @InjectTransactionManager()
  protected async withBlockIds_(
    entryId: string,
    content: DraftContent,
    stored: DraftBlock[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<DraftContent> {
    const known = new Set(stored.map(({ id }) => id))
    const added = content.blocks.flatMap(({ id }) =>
      id === undefined || known.has(id) ? [] : [id]
    )
    if (added.length > 0) {
      const taken = await read<{ id: string }>(
        `select distinct block->>'id' as id
         from storefront_studio_entry_version v,
           jsonb_array_elements(v.content->'blocks') block
         where v.entry_id <> ? and v.deleted_at is null
           and block->>'id' in (${added.map(() => "?").join(", ")})`,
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
    return {
      ...content,
      blocks: content.blocks.map((block) => ({
        ...block,
        id: block.id ?? newBlockId(block.type),
      })),
    }
  }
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

/** For reading and locking only: rows are written with generated methods. */
async function read<Row>(
  sql: string,
  values: (string | number)[],
  sharedContext: Context
): Promise<Row[]> {
  const manager = (sharedContext.transactionManager ??
    sharedContext.manager) as SqlEntityManager
  return await manager.execute(sql, values)
}

/** With the prefix of the block's own table, because its live row gets this id. */
function newBlockId(type: string): string {
  const model = blockTypes.get(type)?.model
  return generateEntityId(undefined, model && idPrefixes.get(model))
}

function notFound(id: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    `There is no entry with the id "${id}".`
  )
}
