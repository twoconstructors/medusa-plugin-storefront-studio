import type {
  Context,
  InferTypeOf,
  Logger,
  ModulesSdkTypes,
} from "@medusajs/framework/types"
import type { SqlEntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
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
  blockTypesOf,
  contentTypes,
  copySlug,
  countByLanguage,
  describeContentType,
  describeDefinition,
  idPrefixOf,
  imageReferences,
  itemsIn,
  listNamed,
  listsIn,
  joinsOf,
  listsOf,
  mapItems,
  recordIn,
  withListsOf,
  withoutIds,
  withoutItemIds,
  withoutReplaces,
  withoutUsedReplaces,
  type ContentError,
  type Definition,
  type DraftBlock,
  type DraftContent,
  type LanguageCounts,
  type RecordIds,
  type StoredContent,
  type StoreImage,
} from "../../definitions"
import { POST } from "../../definitions/content-types/post"
import { POST_CATEGORY } from "../../definitions/content-types/post-category"
import { isSame } from "../../definitions/is-same"
import { isStorableText } from "../../definitions/storable-text"
import {
  storeBlocksNow,
  storeTypesNow,
  type StoreBlock,
} from "../../definitions/registry"
import {
  registerStoreDefinitions,
  reportClashes,
} from "../../definitions/store-definitions"
import {
  recordIdsOf,
  toDraft,
  toDraftSummary,
  toEntry,
  toVersion,
  toVersionSummary,
  type DateFilter,
  type Draft,
  type EntryFilters,
  type EntryHistory,
  type EntryOrder,
  type EntryRow,
  type EntryMark,
  type EntryStatus,
  type EntryWith,
  type ListedDraft,
  type ListedEntry,
  type PreviewVersion,
  type RecordEntry,
  type TranslationStatus,
  type Version,
  type VersionRow,
  type VersionSummary,
} from "./entries"
import {
  EntryChangedError,
  EntryInUseError,
  ImageInUseError,
  InvalidContentError,
  InvalidRedirectsError,
  RevisionConflictError,
  SALES_CHANNEL_REQUIRED,
  ScheduleChangedError,
  TooManyMessagesError,
} from "./errors"
import { addExtraLocales } from "./extra-locales"
import {
  formMessageNotFound,
  toFormMessage,
  type FormMessage,
  type FormMessageFilters,
  type FormMessageOrder,
  type FormMessageRow,
  type NewFormMessage,
} from "./form-messages"
import {
  imageNotFound,
  toImage,
  toImageDetails,
  type Image,
  type ImageColumns,
  type ImageDetails,
  type ImageEntry,
  type ImageFilters,
  type ImageOrder,
  type ImageRow,
  type ImageUse,
  type LiveImageEntry,
  type NewImage,
} from "./images"
import {
  addressIn,
  liveModels,
  productFilter,
  productModel,
  localeAddresses,
  localeModel,
  NOT_LIVE,
  toAddresses,
  toChannelIds,
  toLiveEntry,
  toLiveRows,
  translatedRowIds,
  typeRowId,
  type Addresses,
  type LiveEntry,
  type LiveRow,
  type LiveRows,
  type LiveState,
  type LocaleAddress,
  type PreviousLive,
  type LinkedEntry,
  type ReachableEntry,
} from "./live"
import * as models from "./models"
import {
  keyOf,
  nextOldAddresses,
  NO_ADDRESSES,
  toOldAddresses,
  type OldAddress,
  type OldAddressRow,
} from "./old-addresses"
import {
  parseOptions,
  type FormNotifications,
  type MenuPlace,
  type Paths,
  type PluginOptions,
  type Storefront,
} from "./options"
import {
  checkPlacements,
  describeSlot,
  HOMEPAGE,
  isCovered,
  isDefaultSlot,
  isRoleOfType,
  placementRoles,
  refuseRoleOfType,
  slotOf,
  toPlacement,
  type Placement,
  type PlacementSlot,
  type PlacementSummary,
  type PreviousPlacement,
} from "./placements"
import { installedVersion, isNewer, UpdateCheck } from "./plugin-version"
import {
  findConflicts,
  ownAddress,
  pickRedirect,
  REDIRECT_ID_PREFIX,
  redirectNotFound,
  toRedirect,
  TYPED_ADDRESS,
  wholeAddress,
  type Address,
  type NewRedirect,
  type Redirect,
  type RedirectChange,
  type RedirectFilters,
  type RedirectOrder,
  type PreviousRedirect,
  type RedirectRow,
  type StoredRedirect,
} from "./redirects"
import {
  planImport,
  summaryOf,
  type ImportedRedirect,
  type ImportPlan,
  type ImportSummary,
  type LeftOut,
} from "./redirect-import"
import {
  nothingScheduled,
  toDate,
  toSchedule,
  toScheduledRow,
  toTimeText,
  type Due,
  type PreviousEnd,
  type PreviousSchedule,
  type Refusal,
  type Schedule,
  type ScheduledRow,
  type ScheduleEntryInput,
} from "./schedule"
import {
  reportMissingTables,
  storeTables,
  type LiveTable,
} from "./store-tables"
import type { TextState } from "./texts"
import { inTurn } from "./turns"

/** The parts of content that have blocks and items of lists. */
type ContentWithIds = Pick<StoredContent, "fields" | "blocks">

/** What a save replaced, so that the save can be undone. */
export type PreviousDraft = {
  entry_id: string
  /** The revision the save made. */
  saved_revision: number
  content: StoredContent
  updated_by: string | null
}

export type CreateEntryInput = {
  type: string
  /** What the entry describes, for a type that describes records of Medusa. */
  record_id?: string | null
  /** For a type with a role: whose entry it is. `null` for the default. */
  sales_channel_id?: string | null
  /** For a type with places: the one that it is for, such as `header`. */
  place?: string | null
  /**
   * `null` when it was to be a copy, and there is nothing to copy: then only an
   * entry that is there already can be returned.
   */
  content: DraftContent | null
  user_id: string | null
}

export type SaveDraftInput = {
  id: string
  /** The one that the change is based on. */
  revision: number
  content: DraftContent
  /**
   * In a restore, the content of the version. Its blocks and items count as stored
   * in place of the draft's, so their ids stay.
   */
  restored?: ContentWithIds
  user_id: string | null
}

export type PublishEntryInput = {
  id: string
  /** Of the draft. Not looked at with `scheduled_id`. */
  revision: number
  content: DraftContent
  user_id: string | null
  scheduled_id?: string
  /** When it goes offline. `null` for never. */
  ends_at?: Date | string | null
}

/** A change to what is live, for the texts in Medusa that follow it. */
export type LiveChange = {
  entry_id: string
  /** The `updated_at` that the change gave the entry's row. */
  changed_at: Date | string | null
  /** The rows with texts that were live before it. */
  row_ids: string[]
}

/**
 * Changes the texts in Medusa while the entry is locked, or reads them. The
 * second argument tells whether the entry is still as the change left it; for an
 * undo, whether the change was undone. Returns whether Medusa has the texts of
 * the live version now.
 */
export type ChangeTexts = (
  state: TextState,
  isExpected: boolean
) => Promise<boolean>

/** What an entry has, or is about to have, that others cannot have too. */
type EntryAddresses = { id: string; type: string } & Addresses &
  Pick<DraftContent, "sales_channel_ids">

type InternalService<Row extends object = object> =
  ModulesSdkTypes.IMedusaInternalService<Row>

type Dependencies = {
  logger: Logger
  /** Medusa gives it to every module, but not when a module is tested alone. */
  configModule?: { modules?: Record<string, unknown> }
  baseRepository: { serialize<Result>(data: unknown): Promise<Result> }
  storefrontStudioEntryService: InternalService<EntryRow>
  storefrontStudioEntryVersionService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioEntryVersion>
  >
  storefrontStudioFormSubmissionService: InternalService<FormMessageRow>
  storefrontStudioImageService: InternalService<ImageRow>
  storefrontStudioImageUsageService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioImageUsage>
  >
  storefrontStudioOldAddressService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioOldAddress>
  >
  storefrontStudioPlacementService: InternalService<PlacementRow>
  storefrontStudioRedirectService: InternalService<RedirectRow>
  storefrontStudioEntryTranslationService: InternalService<
    InferTypeOf<typeof models.StorefrontStudioEntryTranslation>
  >
}

type PlacementRow = InferTypeOf<typeof models.StorefrontStudioPlacement>

/** The drafts that `addTranslationCounts` locks at once. */
const DRAFTS_AT_ONCE = 100

/** The largest number that the column can hold. */
const MAX_INTEGER = 2 ** 31 - 1

/**
 * The names of the models whose rows belong to an entry. The messages of visitors
 * do not, although they say which entry they were sent from.
 */
const ownedModels = Object.values(models)
  .filter(
    (model) =>
      "entry_id" in model.parse().schema &&
      model !== models.StorefrontStudioFormSubmission
  )
  .map((model) => model.name)

/** Where a storefront has the entries of a store's own types, by the type. */
const pathsOfStore = (): Record<string, string> =>
  Object.fromEntries(
    storeTypesNow().flatMap(({ definition: { type, ofStore } }) =>
      ofStore ? [[type, ofStore.path]] : []
    )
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
  private readonly updateCheck_ = new UpdateCheck()
  protected readonly repository_: Dependencies["baseRepository"]
  protected readonly entries_: Dependencies["storefrontStudioEntryService"]

  /** Its `upsert` replaces `content` whole; a generated update merges it. */
  protected readonly versions_: Dependencies["storefrontStudioEntryVersionService"]

  protected readonly formMessages_: Dependencies["storefrontStudioFormSubmissionService"]

  protected readonly images_: Dependencies["storefrontStudioImageService"]

  protected readonly imageUsage_: Dependencies["storefrontStudioImageUsageService"]

  protected readonly oldAddresses_: Dependencies["storefrontStudioOldAddressService"]

  protected readonly placements_: Dependencies["storefrontStudioPlacementService"]

  protected readonly redirects_: Dependencies["storefrontStudioRedirectService"]

  protected readonly translations_: Dependencies["storefrontStudioEntryTranslationService"]

  /** The table of one of the plugin's own models. */
  protected readonly ownTable_: (model: string) => LiveTable

  protected readonly options_: PluginOptions

  /** Medusa runs these, once every module is loaded. */
  __hooks = {
    onApplicationStart: async (): Promise<void> => {
      const defined = [...storeTypesNow(), ...this.storeBlocks_]
      reportClashes(
        defined,
        MedusaModule.getAllJoinerConfigs(),
        this.logger_
      )
      await reportMissingTables(defined, this.logger_)
      await addExtraLocales(this.options_.extraLocales, this.logger_)
    },
  }

  /** Fails on a malformed option, which stops the start of the server. */
  constructor(
    container: Dependencies & Record<string, unknown>,
    options?: Record<string, unknown>
  ) {
    super(...arguments)
    this.options_ = parseOptions(options)
    registerStoreDefinitions(options, container.configModule?.modules ?? {})
    this.logger_ = container.logger
    this.repository_ = container.baseRepository
    this.entries_ = container.storefrontStudioEntryService
    this.versions_ = container.storefrontStudioEntryVersionService
    this.formMessages_ = container.storefrontStudioFormSubmissionService
    this.images_ = container.storefrontStudioImageService
    this.imageUsage_ = container.storefrontStudioImageUsageService
    this.oldAddresses_ = container.storefrontStudioOldAddressService
    this.placements_ = container.storefrontStudioPlacementService
    this.redirects_ = container.storefrontStudioRedirectService
    this.translations_ = container.storefrontStudioEntryTranslationService
    this.ownTable_ = (model) =>
      container[`${lowerCaseFirst(model)}Service`] as LiveTable
  }

  /*
   * These read the registry each time, as whatever makes and reads live rows does:
   * with a list of their own, a row could have a definition and no table.
   */

  protected get storeBlocks_(): readonly StoreBlock[] {
    return storeBlocksNow()
  }

  /** The tables of the store's own blocks and content types, by their model. */
  protected get ofStore_(): Map<string, LiveTable> {
    return storeTables([...storeTypesNow(), ...this.storeBlocks_])
  }

  /** Every table that carries `entry_id`, those of the store too. */
  protected get owned_(): Pick<LiveTable, "delete">[] {
    return [
      ...ownedModels.map(this.ownTable_),
      ...this.ofStore_.values(),
    ]
  }

  /** The live tables but the entry's own, by the model's name. */
  protected get live_(): Map<string, LiveTable> {
    const ofStore = this.ofStore_
    return new Map(
      liveModels().map((name) => [
        name,
        ofStore.get(name) ?? this.ownTable_(name),
      ])
    )
  }

  /** The code of the language that originals are in, if the store named it. */
  async getDefaultLocale(): Promise<string | null> {
    return this.options_.defaultLocale
  }

  /** Where a storefront has each kind of content, a store's own types too. */
  async getPaths(): Promise<Paths & Record<string, string>> {
    return { ...pathsOfStore(), ...this.options_.paths }
  }

  /** The places that a menu can be made for, in the order of the option. */
  async getMenuPlaces(): Promise<MenuPlace[]> {
    return this.options_.menus
  }

  /** Whom to tell about a form's message. `null` when nobody is to be told. */
  async getFormNotifications(): Promise<FormNotifications | null> {
    return this.options_.formNotifications
  }

  /** After how many days a form message is deleted. `null` for never. */
  async getFormKeepDays(): Promise<number | null> {
    return this.options_.forms.keepDays
  }

  /**
   * The installed version of the plugin, and a newer one if npm has one. `checked_at` is
   * `null` when that is not known: npm has not answered, or the option is off.
   */
  async getPluginVersion(): Promise<{
    version: string
    newer_version: string | null
    checked_at: Date | null
  }> {
    const version = installedVersion()
    const latest = this.options_.updateCheck
      ? await this.updateCheck_.latest()
      : null
    return {
      version,
      newer_version:
        latest && isNewer(latest.version, version) ? latest.version : null,
      checked_at: latest?.checkedAt ?? null,
    }
  }

  /**
   * The storefronts that can show a preview, in the order of the option. The paths
   * are those of the types whose entries have addresses, and of Medusa's records
   * that have pages with our content, by the type. That of a product is the
   * storefront's own, `product_path`.
   */
  async getStorefronts(): Promise<
    (Storefront & { paths: Record<string, string> })[]
  > {
    const { post, post_category, collection, category } = this.options_.paths
    return this.options_.storefronts.map((storefront) => ({
      ...storefront,
      paths: {
        ...pathsOfStore(),
        page: storefront.page_path,
        post,
        post_category,
        collection,
        category,
      },
    }))
  }

  /**
   * Creates an entry that is not live. Its content must have been checked. A
   * record of Medusa has at most one entry of a type. Of a type with a role, whose
   * placement is made here, each sales channel has at most one, and so has the
   * default. When there is one already, it is returned as it is, and `is_new` is
   * `false`. Whether the channel exists must have been checked.
   */
  @InjectManager()
  @EmitEvents()
  async createEntry(
    input: CreateEntryInput,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; is_new: boolean }> {
    const { type, record_id, sales_channel_id = null, place, content } = input
    const imageIds = content ? imageIdsIn(type, content) : []
    const slot = slotOf(type, sales_channel_id, place)
    const created = await inTurn(
      [
        ...imageIds,
        ...(record_id ? [record_id] : []),
        ...(slot ? [slotKey(slot)] : []),
      ],
      () => this.createEntry_(input, imageIds, sharedContext)
    )
    return "existing" in created
      ? { entry: created.existing, is_new: false }
      : {
          entry: toEntry(
            created.entry,
            toDraft(created.version),
            {},
            created.placements
          ),
          is_new: true,
        }
  }

  @InjectTransactionManager()
  protected async createEntry_(
    input: CreateEntryInput,
    imageIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    | { entry: EntryRow; version: VersionRow; placements: PlacementSummary[] }
    | { existing: EntryWith<Draft> }
  > {
    const { type, record_id = null, sales_channel_id = null, place } = input
    if ((contentTypes.get(type)?.record !== undefined) !== (record_id !== null)) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `An entry of the type "${type}" ${record_id === null ? "needs" : "cannot have"} a record that it describes.`
      )
    }
    const images = await lockImages(imageIds, sharedContext)
    if (record_id !== null) {
      await lockKeys(
        [`storefront_studio_record:${type}:${record_id}`],
        sharedContext
      )
      // Read after the lock, so this finds what another one has just created.
      const id = await findRecordEntry(type, record_id, sharedContext)
      if (id !== undefined) {
        return { existing: await this.retrieveEntry_(id, sharedContext) }
      }
    }
    const slot = slotOf(type, sales_channel_id, place)
    if (slot) {
      await lockSlots([slot], sharedContext)
      // Read after the lock, as above.
      const current = await this.findPlacement_(slot, sharedContext)
      if (current) {
        return {
          existing: await this.retrieveEntry_(current.entry_id, sharedContext),
        }
      }
    }
    // Only now, because it does not matter when there is an entry already.
    if (input.content === null) {
      throw new InvalidContentError([
        contentTypes.get(type)?.hasPlaces
          ? {
              path: "copy_from",
              code: "nothing_to_copy",
              message: "There is nothing of this type with this id to copy.",
            }
          : {
              path: "copy_default",
              code: "nothing_to_copy",
              message: "There is no default to copy yet.",
            },
      ])
    }
    // There is no earlier draft that an id could come from.
    refuseIds(type, input.content, () => true)
    const content = withIds(type, input.content)
    const entry = await this.entries_.create({ type, record_id }, sharedContext)
    const placement =
      slot &&
      (await this.writePlacement_(
        { ...slot, entry_id: entry.id },
        undefined,
        sharedContext
      ))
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
    await this.writeTranslationCounts_(entry, content, sharedContext)
    await this.writeImageUse_(entry.id, version.id, images, sharedContext)
    return {
      entry,
      version,
      placements: placement && slot ? [{ id: placement.id, ...slot }] : [],
    }
  }

  /**
   * Replaces the images that a version names with these, in the transaction that
   * writes the version. `lockImages` must have returned them.
   */
  @InjectTransactionManager()
  protected async writeImageUse_(
    entryId: string,
    versionId: string,
    imageIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const current = await this.imageUsage_.list(
      { version_id: versionId },
      {},
      sharedContext
    )
    const named = new Set(imageIds)
    await this.imageUsage_.delete(
      current.flatMap(({ id, image_id }) => (named.has(image_id) ? [] : [id])),
      sharedContext
    )
    const known = new Set(current.map(({ image_id }) => image_id))
    await this.imageUsage_.upsert(
      imageIds
        .filter((id) => !known.has(id))
        .map((image_id) => ({
          image_id,
          entry_id: entryId,
          version_id: versionId,
        })),
      sharedContext
    )
  }

  /**
   * Replaces the counts of an entry's translations with those of its new draft,
   * in the transaction that writes the draft and under the draft's lock.
   */
  @InjectTransactionManager()
  protected async writeTranslationCounts_(
    { id: entry_id, type }: Pick<EntryRow, "id" | "type">,
    content: StoredContent,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const current = await this.translations_.list(
      { entry_id },
      {},
      sharedContext
    )
    const ids = new Map(current.map(({ locale, id }) => [locale, id]))
    const definition = contentTypes.get(type)
    const rows = countByLanguage(content, {
      type: definition && describeContentType(definition),
      blockTypes: [...blockTypesOf(type).values()].map(describeDefinition),
    }).map((counts) => ({ ...counts, id: ids.get(counts.locale), entry_id }))
    const kept = new Set(rows.map(({ id }) => id))
    await this.translations_.delete(
      current.flatMap(({ id }) => (kept.has(id) ? [] : [id])),
      sharedContext
    )
    await this.translations_.upsert(rows, sharedContext)
  }

  /**
   * Counts the translations of some drafts that were last saved before there was
   * a table for it. Returns how many there were: none when all are done.
   */
  @InjectManager()
  @EmitEvents()
  async addTranslationCounts(
    @MedusaContext() sharedContext: Context = {}
  ): Promise<number> {
    return await this.addTranslationCounts_(sharedContext)
  }

  @InjectTransactionManager()
  protected async addTranslationCounts_(
    @MedusaContext() sharedContext: Context = {}
  ): Promise<number> {
    // With a lock, which gives the content that the last save left.
    const drafts = await read<{
      id: string
      type: string
      content: StoredContent
    }>(
      `select e.id, e.type, v.content from storefront_studio_entry_version v
       join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
       where v.status = 'draft' and v.deleted_at is null
         and not exists (
           select 1 from storefront_studio_entry_translation t
           where t.entry_id = v.entry_id and t.locale is null
             and t.deleted_at is null
         )
       order by v.entry_id limit ? for update of v`,
      [DRAFTS_AT_ONCE],
      sharedContext
    )
    for (const { content, ...entry } of drafts) {
      await this.writeTranslationCounts_(entry, content, sharedContext)
    }
    return drafts.length
  }

  /** The id of the entry that describes a record of Medusa, such as a product. */
  @InjectManager()
  async findRecordEntryId(
    type: string,
    recordId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | undefined> {
    return await findRecordEntry(type, recordId, sharedContext)
  }

  /** The id of the entry that is used there, live or not. */
  @InjectManager()
  async findPlacedEntryId(
    { role, sales_channel_id }: PlacementSlot,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | undefined> {
    const channel = sales_channel_id === null ? [] : [sales_channel_id]
    const [placement] = await findPlacements(
      `role = ? and sales_channel_id ${channel.length > 0 ? "= ?" : "is null"}`,
      [role, ...channel],
      sharedContext
    )
    return placement?.entry_id
  }

  /**
   * Undoes `createEntry`, unless the entry was published and placed since. One
   * that a second create would return also stays when it was saved or published
   * since: someone else can have got the same one from a create of their own.
   * `removeTexts` is as for `deleteEntry`.
   */
  @InjectManager()
  @EmitEvents()
  async removeCreatedEntry(
    id: string,
    removeTexts?: (state: TextState) => Promise<void>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    try {
      await this.deleteEntryRows_(id, removeTexts, true, sharedContext)
    } catch (error) {
      const reason =
        error instanceof EntryInUseError
          ? `it is in use as ${error.placements.map(describeSlot).join(", ")}`
          : error instanceof EntryChangedError
            ? "it was saved or published since"
            : undefined
      if (reason === undefined) {
        throw error
      }
      this.logger_.warn(
        `The entry "${id}" stays, although creating it is undone: ${reason}.`
      )
    }
  }

  /**
   * Deletes an entry for good, with its history. Returns what an event has of it:
   * `slug` and `locales` are the addresses it had when it was live. One that is
   * placed is refused; of a type with a role, only the default. `removeTexts`
   * runs before anything is deleted, under the entry's lock, and removes its
   * translations from Medusa: nobody can publish new ones after it.
   */
  @InjectManager()
  @EmitEvents()
  async deleteEntry(
    id: string,
    removeTexts?: (state: TextState) => Promise<void>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    RecordIds & {
      type: string
      slug: string | null
      locales: LocaleAddress[]
    }
  > {
    const deleted = await this.deleteEntryRows_(
      id,
      removeTexts,
      false,
      sharedContext
    )
    if (!deleted) {
      throw notFound(id)
    }
    const { type, record, addresses } = deleted
    return {
      type,
      ...record,
      slug: addresses.slug,
      locales: localeAddresses(addresses),
    }
  }

  /**
   * Deletes the entry and its rows in every table, under the locks of the entry,
   * its draft and its live addresses. Returns its type, what it describes and its
   * addresses, if there was one. `isUndo` is for undoing its creation, and refuses
   * one that was changed since when a second create would return it.
   */
  @InjectTransactionManager()
  protected async deleteEntryRows_(
    id: string,
    removeTexts: ((state: TextState) => Promise<void>) | undefined,
    isUndo: boolean,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    | { type: string; record: RecordIds; addresses: Addresses }
    | undefined
  > {
    const entry = await this.lockEntry_(id, sharedContext)
    if (!entry) {
      return undefined
    }
    const { type } = entry
    const { record, role, canLoseDefault } = contentTypes.get(type) ?? {}
    // One of a type with a role is always placed, and its placement goes with it.
    const placements =
      role === undefined ? [] : await placementsOf(id, sharedContext)
    if (role === undefined) {
      await refusePlaced(id, sharedContext)
    } else if (
      !isUndo &&
      !canLoseDefault &&
      placements.some(isDefaultSlot)
    ) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "This is used wherever there is nothing else, so it cannot be deleted."
      )
    }
    const keepsChanged = isUndo && (record !== undefined || role !== undefined)
    // Before Medusa's texts are touched. Nobody can publish it from here on.
    if (keepsChanged) {
      await refuseChanged(id, sharedContext)
    }
    const live = await this.readLive_(entry, sharedContext)
    const addresses = toAddresses(live)
    // Before the locks on the addresses, which other entries can wait for.
    await removeTexts?.({
      changed_at: entry.updated_at,
      live: null,
      base: null,
      // Medusa can have a translation of the entry's own row also when nothing
      // of it is live.
      gone_ids: [...new Set([id, ...translatedRowIds(id, live)])],
    })
    // A save holds only this lock, and one that is not done yet would leave its
    // new rows behind. Not before `removeTexts`, which needs a connection while
    // saves that wait for the lock hold theirs.
    await this.lockDraft_(id, sharedContext)
    // Again, for a save that was done in between.
    if (keepsChanged) {
      await refuseChanged(id, sharedContext)
    }
    // Someone who deletes one of its images deletes the same rows of its use.
    await lockImagesOf(id, sharedContext)
    await lockAddresses(type, [addresses], sharedContext)
    // A create for one of them waits, and then makes a new entry.
    await lockSlots(placements, sharedContext)
    for (const table of this.owned_) {
      await table.delete({ entry_id: id }, sharedContext)
    }
    await this.entries_.delete(id, sharedContext)
    return { type, record: recordIdsOf(entry), addresses }
  }

  /**
   * Makes the draft live and adds it to the history, if `revision` is still its
   * revision. `content` must be the draft's, checked for publishing. What a publish
   * has added to it goes into the draft as well, which keeps its revision: nobody
   * typed it.
   * With `scheduled_id`, `content` is that of the scheduled version instead, and the
   * draft can have been saved since. Either way, nothing is scheduled any more after
   * it. Without `ends_at`, an end that is still to come stays.
   */
  @InjectManager()
  @EmitEvents()
  async publishEntry(
    input: PublishEntryInput,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousLive }> {
    const imageIds = await imageIdsOf(input.id, input.content, sharedContext)
    const {
      row,
      draft,
      version,
      live,
      old_addresses,
      placements,
      scheduled,
      completed,
    } = await inTurn(
      [input.id, ...namedEntryIds(input.content), ...imageIds],
      () => this.publishEntry_(input, imageIds, sharedContext)
    )
    return {
      // As `retrieveEntry` returns it once its texts are in Medusa.
      entry: toEntry(
        row,
        // One that was saved since a schedule can have some of its own.
        draft.revision === version.revision
          ? withoutReplaces(toDraft(draft))
          : toDraft(draft),
        { revision: version.revision, ends_at: toTimeText(version.ends_at) },
        placements
      ),
      previous: {
        entry_id: input.id,
        // Set by the commit.
        changed_at: row.updated_at,
        version_id: version.id,
        live,
        old_addresses,
        scheduled,
        ends_at: toTimeText(version.ends_at),
        completed,
      },
    }
  }

  @InjectTransactionManager()
  protected async publishEntry_(
    input: PublishEntryInput,
    imageIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    row: EntryRow
    draft: VersionRow
    version: VersionRow
    live: LiveState
    old_addresses: OldAddressRow[]
    placements: PlacementSummary[]
    scheduled: ScheduledRow | null
    completed: PreviousLive["completed"]
  }> {
    const { id, content, user_id, scheduled_id } = input
    const images = await lockImages(imageIds, sharedContext)
    const entry = await this.lockEntry_(id, sharedContext)
    let draft = entry && (await this.lockDraft_(id, sharedContext))
    if (!entry || !draft) {
      throw notFound(id)
    }
    const scheduled = await this.findScheduled_(id, sharedContext)
    const source = scheduled_id === undefined ? draft : scheduled
    if (!source || (scheduled_id ?? draft.id) !== source.id) {
      throw new ScheduleChangedError()
    }
    if (source === draft && draft.revision !== input.revision) {
      throw new RevisionConflictError(toDraftSummary(draft), "published")
    }
    const { revision } = source

    const live = await this.readLive_(entry, sharedContext)
    const { type } = entry
    await lockAddresses(type, [toAddresses(live), content], sharedContext)
    const { slug, sales_channel_ids, translations } = content
    const placements = await placementsOf(id, sharedContext)
    const errors = [
      ...(await this.checkAddresses(
        { id, type, slug, sales_channel_ids, translations },
        sharedContext
      )),
      ...checkPlacements(placements, sales_channel_ids),
    ]
    if (errors.length > 0) {
      throw new InvalidContentError(errors)
    }

    const last = await lastVersion(id, sharedContext)
    const publishedAt = new Date()
    const chosenEnd = source === draft ? input.ends_at : source.ends_at
    if (chosenEnd) {
      await refuseEnd(entry, sharedContext)
    }
    // One that has passed would take the entry offline again at once.
    const currentEnd =
      entry.published_at !== null &&
      last?.ends_at &&
      new Date(last.ends_at) > publishedAt
        ? last.ends_at
        : null
    const completed = completedDraft(
      type,
      draft.content,
      source.content,
      content
    )
    const before = completed && {
      revision: draft.revision,
      content: draft.content,
    }
    const taken = scheduled && toScheduledRow(scheduled)
    const version = await this.versions_.upsert(
      {
        entry_id: id,
        status: "published",
        number: (last?.number ?? 0) + 1,
        revision,
        title: content.title,
        slug: content.slug,
        content,
        starts_at: source === draft ? null : source.starts_at,
        ends_at: toDate(chosenEnd === undefined ? currentEnd : chosenEnd),
        created_by: user_id,
        updated_by: user_id,
        created_at: publishedAt,
      },
      sharedContext
    )
    await this.writeImageUse_(id, version.id, images, sharedContext)
    if (taken) {
      await this.deleteScheduled_(taken.id, sharedContext)
    }
    if (completed) {
      draft = await this.writeDraftContent_(draft.id, completed, sharedContext)
    }
    const row = await this.writeLive_(
      id,
      live.rows,
      {
        title: content.title,
        // Only an entry of a type without addresses has none.
        slug: content.slug === "" ? null : content.slug,
        published_at: publishedAt,
        all_channels: sales_channel_ids === null,
        // Until `changeTexts` has written the new ones.
        texts_version_id: live.texts_version_id,
        rows: toLiveRows(entry, content, live.rows),
      },
      sharedContext
    )
    const old_addresses = await this.changeOldAddresses_(
      entry,
      (rows) =>
        nextOldAddresses(rows, toAddresses(live), content, publishedAt),
      sharedContext
    )
    return {
      row,
      draft,
      version,
      live,
      old_addresses,
      placements,
      scheduled: taken ?? null,
      completed: before,
    }
  }

  /**
   * Only what a publish adds, which is no save, so the revision stays. Medusa moves the
   * time of the last save all the same.
   */
  @InjectTransactionManager()
  protected async writeDraftContent_(
    id: string,
    content: StoredContent,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<VersionRow> {
    return await this.versions_.upsert({ id, content }, sharedContext)
  }

  /** The scheduled version of an entry, which must be locked before a change to it. */
  @InjectTransactionManager()
  protected async findScheduled_(
    entryId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<VersionRow | undefined> {
    const [scheduled] = await this.versions_.list(
      { entry_id: entryId, status: "scheduled" },
      {},
      sharedContext
    )
    return scheduled
  }

  @InjectTransactionManager()
  protected async deleteScheduled_(
    versionId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.imageUsage_.delete({ version_id: versionId }, sharedContext)
    await this.versions_.delete(versionId, sharedContext)
  }

  /**
   * Writes the scheduled version of a locked entry, which must have none. Without an
   * `id` it gets a new one. An image that is gone stays gone.
   */
  @InjectTransactionManager()
  protected async writeScheduled_(
    { id: entry_id, type }: Pick<EntryRow, "id" | "type">,
    row: Omit<ScheduledRow, "id"> & { id?: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<VersionRow> {
    const images = await lockImages(
      imageIdsIn(type, row.content),
      sharedContext
    )
    const version = await this.versions_.upsert(
      {
        ...row,
        entry_id,
        status: "scheduled",
        number: null,
        title: row.content.title,
        slug: row.content.slug,
        starts_at: toDate(row.starts_at),
        ends_at: toDate(row.ends_at),
        updated_by: row.created_by,
        // A workflow turns the dates of what it undoes into texts.
        created_at: new Date(row.created_at),
      },
      sharedContext
    )
    await this.writeImageUse_(entry_id, version.id, images, sharedContext)
    return version
  }

  /** The content of a scheduled version, unless it was changed or taken away since. */
  @InjectManager()
  async retrieveScheduled(
    entryId: string,
    scheduledId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Draft> {
    const [version] = await this.listStorefrontStudioEntryVersions(
      { id: scheduledId, entry_id: entryId, status: "scheduled" },
      {},
      sharedContext
    )
    if (!version) {
      throw new ScheduleChangedError()
    }
    return toDraft(version)
  }

  /**
   * Keeps content to go live at a time, in place of what was scheduled before. The
   * draft can be changed meanwhile. Any change makes a new version, so that its id
   * tells whether it is still the same schedule.
   */
  @InjectManager()
  @EmitEvents()
  async scheduleEntry(
    input: ScheduleEntryInput,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousSchedule }> {
    const imageIds = await imageIdsOf(input.id, input.content, sharedContext)
    const { entry, version, previous, publishedId } = await inTurn(
      [input.id, ...imageIds],
      () => this.scheduleEntry_(input, imageIds, sharedContext)
    )
    return {
      entry: { ...entry, scheduled: toSchedule(version) },
      previous: {
        entry_id: input.id,
        published_id: publishedId,
        left_id: version.id,
        scheduled: previous,
      },
    }
  }

  @InjectTransactionManager()
  protected async scheduleEntry_(
    input: ScheduleEntryInput,
    imageIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    entry: EntryWith<Draft>
    version: VersionRow
    previous: ScheduledRow | null
    publishedId: string | null
  }> {
    const { id, scheduled_id, ends_at } = input
    // Before the other locks, as in a save.
    await lockImages(imageIds, sharedContext)
    const { row, entry, scheduled, publishedId } = await this.lockSchedule_(
      id,
      sharedContext
    )
    if (scheduled_id === null) {
      if (entry.draft.revision !== input.revision) {
        throw new RevisionConflictError(entry.draft, "scheduled")
      }
    } else if (scheduled?.id !== scheduled_id) {
      throw new ScheduleChangedError()
    }
    if (ends_at !== null) {
      await refuseEnd(row, sharedContext)
    }
    const previous = scheduled && toScheduledRow(scheduled)
    if (previous) {
      await this.deleteScheduled_(previous.id, sharedContext)
    }
    const version = await this.writeScheduled_(
      row,
      {
        revision: input.revision,
        content: input.content,
        starts_at: input.starts_at,
        starts_on: input.starts_on,
        ends_at,
        refusal: null,
        created_by: input.user_id,
        created_at: new Date(),
      },
      sharedContext
    )
    return { entry, version, previous: previous ?? null, publishedId }
  }

  /** The entry and what is scheduled of it, for a change to that. */
  @InjectTransactionManager()
  protected async lockSchedule_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    row: EntryRow
    entry: EntryWith<Draft>
    scheduled: VersionRow | undefined
    /** The last version in its history. */
    publishedId: string | null
  }> {
    const row = await this.lockEntry_(id, sharedContext)
    if (!row) {
      throw notFound(id)
    }
    await this.lockDraft_(id, sharedContext)
    return {
      row,
      // Before anything is written, after which nothing should read it.
      entry: await this.retrieveEntry_(id, sharedContext),
      scheduled: await this.findScheduled_(id, sharedContext),
      publishedId: (await lastVersion(id, sharedContext))?.id ?? null,
    }
  }

  /** Takes what is scheduled away, also when it was refused. What is live stays. */
  @InjectManager()
  @EmitEvents()
  async cancelSchedule(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousSchedule }> {
    return await inTurn([id], () => this.cancelSchedule_(id, sharedContext))
  }

  @InjectTransactionManager()
  protected async cancelSchedule_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousSchedule }> {
    const { entry, scheduled, publishedId } = await this.lockSchedule_(
      id,
      sharedContext
    )
    if (!scheduled) {
      // It can have gone live just now, which whoever cancels it has to know.
      throw nothingScheduled(id)
    }
    const previous = toScheduledRow(scheduled)
    await this.deleteScheduled_(previous.id, sharedContext)
    return {
      entry: { ...entry, scheduled: null },
      previous: {
        entry_id: id,
        published_id: publishedId,
        left_id: null,
        scheduled: previous,
      },
    }
  }

  /**
   * Undoes `scheduleEntry` or `cancelSchedule`, unless the schedule was changed or
   * the entry was published since.
   */
  @InjectManager()
  @EmitEvents()
  async undoSchedule(
    previous: PreviousSchedule,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await inTurn([previous.entry_id], () =>
      this.undoSchedule_(previous, sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async undoSchedule_(
    { entry_id, published_id, left_id, scheduled }: PreviousSchedule,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const entry = await this.lockEntry_(entry_id, sharedContext)
    const current = entry && (await this.findScheduled_(entry_id, sharedContext))
    const last = entry && (await lastVersion(entry_id, sharedContext))
    if (
      !entry ||
      (current?.id ?? null) !== left_id ||
      (last?.id ?? null) !== published_id
    ) {
      return
    }
    if (current) {
      await this.deleteScheduled_(current.id, sharedContext)
    }
    if (scheduled) {
      await this.writeScheduled_(entry, scheduled, sharedContext)
    }
  }

  /**
   * Changes when a live entry goes offline, `null` for never. What is scheduled has
   * an end of its own, which stays.
   */
  @InjectManager()
  @EmitEvents()
  async changeEnd(
    id: string,
    endsAt: Date | string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousEnd }> {
    return await inTurn([id], () => this.changeEnd_(id, endsAt, sharedContext))
  }

  @InjectTransactionManager()
  protected async changeEnd_(
    id: string,
    endsAt: Date | string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousEnd }> {
    const { row, entry } = await this.lockSchedule_(id, sharedContext)
    const last = await lastVersion(id, sharedContext)
    if (row.published_at === null || !last) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The entry is not live, so it has no end."
      )
    }
    if (endsAt !== null) {
      await refuseEnd(row, sharedContext)
    }
    await this.versions_.upsert(
      { id: last.id, ends_at: toDate(endsAt), refusal: null },
      sharedContext
    )
    return {
      entry: { ...entry, ends_at: toTimeText(endsAt), end_refusal: null },
      previous: {
        entry_id: id,
        version_id: last.id,
        ends_at: last.ends_at,
        refusal: last.refusal,
        changed_to: endsAt,
      },
    }
  }

  /** Undoes `changeEnd`, unless the entry was published or its end changed since. */
  @InjectManager()
  @EmitEvents()
  async undoChangeEnd(
    previous: PreviousEnd,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.undoChangeEnd_(previous, sharedContext)
  }

  @InjectTransactionManager()
  protected async undoChangeEnd_(
    { entry_id, version_id, ends_at, refusal, changed_to }: PreviousEnd,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.lockEntry_(entry_id, sharedContext)
    const last = await lastVersion(entry_id, sharedContext)
    if (
      last?.id !== version_id ||
      timeOf(last.ends_at) !== timeOf(changed_to)
    ) {
      return
    }
    await this.versions_.upsert(
      { id: version_id, ends_at: toDate(ends_at), refusal },
      sharedContext
    )
  }

  /**
   * What has to go live now and what has to go offline, the earliest first. Without
   * what was refused.
   */
  @InjectManager()
  async listDue(
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ starts: Due[]; ends: Due[] }> {
    const list = async (column: string, condition: string) => {
      const rows = await read<Due>(
        `select v.entry_id, v.id as version_id, v.revision, v.${column} as due_at,
           v.starts_on, v.created_by
         from storefront_studio_entry_version v
         join storefront_studio_entry e
           on e.id = v.entry_id and e.deleted_at is null
         where ${condition} and v.${column} <= ?::timestamptz
           and v.refusal is null and v.deleted_at is null
         order by v.${column}, v.id`,
        [new Date().toISOString()],
        sharedContext
      )
      return rows.map((row) => ({
        ...row,
        due_at: new Date(row.due_at).toISOString(),
      }))
    }
    return {
      starts: await list("starts_at", "v.status = 'scheduled'"),
      ends: await list("ends_at", `v.ends_at is not null and ${isLiveVersion}`),
    }
  }

  /**
   * Keeps why something that was due did not happen, so that it is not tried again.
   * Returns whether it was still due: if not, nobody has to hear of it.
   */
  @InjectManager()
  @EmitEvents()
  async refuseDue(
    { entry_id, version_id }: Pick<Due, "entry_id" | "version_id">,
    refusal: Refusal,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await this.refuseDue_(entry_id, version_id, refusal, sharedContext)
  }

  @InjectTransactionManager()
  protected async refuseDue_(
    entryId: string,
    versionId: string,
    refusal: Refusal,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    const entry = await this.lockEntry_(entryId, sharedContext)
    if (!entry) {
      return false
    }
    const scheduled = await this.findScheduled_(entryId, sharedContext)
    const last = await lastVersion(entryId, sharedContext)
    const due =
      scheduled?.id === versionId
        ? scheduled
        : last?.id === versionId && hasEnded(entry, last)
          ? last
          : undefined
    if (!due || due.refusal) {
      return false
    }
    await this.versions_.upsert({ id: versionId, refusal }, sharedContext)
    return true
  }

  /**
   * Takes an entry offline and frees its addresses. The draft and the history
   * stay. `previous` is `null` when the entry was not live. A live one that is
   * placed is refused, and any of a type with a role. What is scheduled stays.
   * `isEnd` is for an entry whose end has come, and refuses any other.
   */
  @InjectManager()
  @EmitEvents()
  async unpublishEntry(
    id: string,
    isEnd = false,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousLive | null }> {
    const { row, draft, live, old_addresses, placements, scheduled } =
      await inTurn([id], () => this.unpublishEntry_(id, isEnd, sharedContext))
    return {
      // Nothing is read after the commit: a failure there could not be undone.
      entry: toEntry(row, toDraft(draft), { scheduled }, placements),
      previous: live && {
        entry_id: id,
        changed_at: row.updated_at,
        version_id: null,
        live,
        old_addresses,
      },
    }
  }

  @InjectTransactionManager()
  protected async unpublishEntry_(
    id: string,
    isEnd: boolean,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    row: EntryRow
    draft: VersionRow
    live: LiveState | null
    old_addresses: OldAddressRow[]
    placements: PlacementSummary[]
    scheduled: Schedule | null
  }> {
    const entry = await this.lockEntry_(id, sharedContext)
    const draft = entry && (await this.lockDraft_(id, sharedContext))
    if (!entry || !draft) {
      throw notFound(id)
    }
    if (isEnd && !hasEnded(entry, await lastVersion(id, sharedContext))) {
      throw new ScheduleChangedError()
    }
    const scheduled = await scheduleOf(id, sharedContext)
    refuseOffline(entry.type)
    if (entry.published_at === null) {
      // It can have some: see `undoLiveChange`.
      const placements = await placementsOf(id, sharedContext)
      // Marks the row, so that the undo of an earlier unpublish sees that
      // someone else wants the entry offline too.
      const row = await this.entries_.update(
        { id, updated_at: new Date() },
        sharedContext
      )
      return {
        row,
        draft,
        live: null,
        old_addresses: [],
        placements,
        scheduled,
      }
    }
    await refusePlaced(id, sharedContext)
    const live = await this.readLive_(entry, sharedContext)
    await lockAddresses(entry.type, [toAddresses(live)], sharedContext)
    const row = await this.writeLive_(id, live.rows, NOT_LIVE, sharedContext)
    const old_addresses = await this.changeOldAddresses_(
      entry,
      (rows) =>
        nextOldAddresses(rows, toAddresses(live), NO_ADDRESSES, new Date()),
      sharedContext
    )
    return { row, draft, live, old_addresses, placements: [], scheduled }
  }

  /**
   * Undoes `publishEntry` or `unpublishEntry`, unless the entry was published,
   * unpublished or deleted since, or has a placement that the old state does
   * not cover. When another entry took one of the old addresses in between, in
   * its language and in one of the old channels, this one ends up offline, with
   * the placements it has: two live entries that share a channel never share an
   * address in a language.
   * What it puts back is what the change found, also when that was itself the
   * work of a publish that has failed since.
   * `changeTexts` runs last, unless the entry was changed since.
   */
  @InjectManager()
  @EmitEvents()
  async undoLiveChange(
    previous: PreviousLive,
    changeTexts?: ChangeTexts,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.undoLiveChange_(previous, changeTexts, sharedContext)
  }

  @InjectTransactionManager()
  protected async undoLiveChange_(
    {
      entry_id: id,
      changed_at,
      version_id,
      live,
      old_addresses,
      scheduled,
      ends_at,
      completed,
    }: PreviousLive,
    changeTexts: ChangeTexts | undefined,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const entry = await this.lockEntry_(id, sharedContext)
    // Every publish, unpublish and undo of one writes the entry's row.
    if (!entry || timeOf(entry.updated_at) !== timeOf(changed_at)) {
      return
    }
    const { type } = entry
    const current = await this.readLive_(entry, sharedContext)
    // A placement does not, so that a workflow that publishes an entry, places
    // it and then fails can undo both. One that the old state does not cover was
    // set since, by someone else or by a change that could not be undone. Of a
    // type with a role, it is there from the start and counts only while live.
    const placements =
      contentTypes.get(type)?.role === undefined
        ? await placementsOf(id, sharedContext)
        : []
    const uncovered =
      live.published_at === null
        ? placements
        : placements.filter((slot) => !isCovered(slot, toChannelIds(live)))
    if (uncovered.length > 0) {
      this.logger_.warn(
        `The entry "${id}" stays as it is live, although the change is undone: it is in use as ${uncovered.map(describeSlot).join(", ")}.`
      )
      await this.changeTexts_(
        entry,
        current,
        { row_ids: [], isExpected: false },
        changeTexts,
        sharedContext
      )
      return
    }

    // Otherwise an image that is only in the old version could be deleted while
    // this makes it live again. One that is gone already stays gone.
    await lockImagesOf(id, sharedContext)
    const old = toAddresses(live)
    await lockAddresses(type, [toAddresses(current), old], sharedContext)
    const taken = await takenLanguages(
      { id, type, ...old, sales_channel_ids: toChannelIds(live) },
      sharedContext
    )
    if (taken.length > 0) {
      const names = taken.map(({ locale }) =>
        locale === null
          ? `"${old.slug}"`
          : `"${addressIn(old, locale)}" in the language "${locale}"`
      )
      this.logger_.warn(
        `The entry "${id}" is offline: undoing a change needed what another entry has now as its address in one of its sales channels: ${names.join(", ")}.`
      )
    }
    const next = taken.length > 0 ? NOT_LIVE : live
    await this.writeLive_(id, current.rows, next, sharedContext)
    await this.changeOldAddresses_(
      entry,
      () =>
        taken.length > 0
          ? nextOldAddresses(old_addresses, old, NO_ADDRESSES, new Date())
          : old_addresses,
      sharedContext
    )
    if (version_id !== null) {
      const undone = await lastVersion(id, sharedContext)
      await this.versions_.delete(version_id, sharedContext)
      await this.imageUsage_.delete({ version_id }, sharedContext)
      const isEndChanged =
        undone?.id === version_id && timeOf(undone.ends_at) !== timeOf(ends_at)
      const last = isEndChanged && (await lastVersion(id, sharedContext))
      // Someone has chosen it for the entry meanwhile, not for this version.
      if (last && next.published_at !== null) {
        await this.versions_.upsert(
          {
            id: last.id,
            ends_at: toDate(undone.ends_at),
            refusal: undone.refusal,
          },
          sharedContext
        )
      }
    }
    // Unless someone scheduled it again since.
    if (scheduled && !(await this.findScheduled_(id, sharedContext))) {
      await this.writeScheduled_(entry, scheduled, sharedContext)
    }
    // Otherwise a post would keep the day of a publish that never was.
    const draft = completed && (await this.lockDraft_(id, sharedContext))
    if (draft?.revision === completed?.revision && draft && completed) {
      await this.writeDraftContent_(draft.id, completed.content, sharedContext)
    }
    await this.changeTexts_(
      entry,
      next,
      {
        row_ids: [
          ...translatedRowIds(id, current),
          ...translatedRowIds(id, live),
        ],
        isExpected: true,
      },
      changeTexts,
      sharedContext
    )
  }

  /**
   * Replaces the old addresses of a locked entry with what `change` makes of them,
   * and returns what they were. An entry of a type without addresses has none.
   */
  @InjectTransactionManager()
  protected async changeOldAddresses_(
    { id, type }: Pick<EntryRow, "id" | "type">,
    change: (rows: OldAddressRow[]) => OldAddressRow[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<OldAddressRow[]> {
    if (!contentTypes.get(type)?.isAddressed) {
      return []
    }
    const rows = await readOldAddresses(id, sharedContext)
    const next = change(rows)
    const kept = new Set(next.map((row) => row.id))
    const removed = rows.flatMap((row) =>
      row.id !== undefined && !kept.has(row.id) ? [row.id] : []
    )
    const known = new Set(rows.map((row) => row.id))
    const added = next.filter((row) => row.id === undefined || !known.has(row.id))
    if (removed.length > 0) {
      await this.oldAddresses_.delete(removed, sharedContext)
    }
    if (added.length > 0) {
      await this.oldAddresses_.create(
        added.map((row) => ({
          ...row,
          entry_id: id,
          // A workflow turns the dates of what it undoes into texts.
          stopped_at: new Date(row.stopped_at),
        })),
        sharedContext
      )
    }
    return rows
  }

  /** The addresses that an entry had while it was live, the last one first. */
  @InjectManager()
  async listOldAddresses(
    entryId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<OldAddress[]> {
    return toOldAddresses(await readOldAddresses(entryId, sharedContext))
  }

  /**
   * Finds the old addresses of entries in their published versions, for those from
   * before there was a table for them. It adds only what is missing. Each call does
   * the entry after the id that the one before returned, and the last returns `null`.
   * One at a time: with the locks of several, this and the publish of a post, which
   * also locks its categories, could wait for each other.
   */
  @InjectManager()
  @EmitEvents()
  async fillOldAddresses(
    after: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | null> {
    return await this.fillOldAddresses_(after, sharedContext)
  }

  @InjectTransactionManager()
  protected async fillOldAddresses_(
    after: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | null> {
    const [next] = await read<{ id: string }>(
      `select id from storefront_studio_entry
       where id > ? and deleted_at is null order by id limit 1`,
      [after ?? ""],
      sharedContext
    )
    if (!next) {
      return null
    }
    const { id } = next
    // Not in the query above, which would find none when this one is deleted
    // while it waits, and the rest would be left out.
    await this.lockEntry_(id, sharedContext)
    // Read after the lock, so this is what the last change left.
    const [entry] = await read<
      Pick<EntryRow, "id" | "type" | "updated_at"> & {
        is_live: boolean
        slug: string | null
        locales: Record<string, string>
      }
    >(
      `select e.id, e.type, e.updated_at, e.published_at is not null as is_live,
         e.slug, coalesce((
           select jsonb_object_agg(l.locale, coalesce(l.slug, ''))
           from storefront_studio_entry_locale l
           where l.entry_id = e.id and l.deleted_at is null
         ), '{}') as locales
       from storefront_studio_entry e where e.id = ?`,
      [id],
      sharedContext
    )
    const versions = await read<{
      created_at: Date | string
      slug: string
      locales: Record<string, string>
    }>(
      `select v.created_at, v.slug, coalesce((
           select jsonb_object_agg(t.key, coalesce(t.value->>'slug', ''))
           from jsonb_each(v.content->'translations') t
         ), '{}') as locales
       from storefront_studio_entry_version v
       where v.entry_id = ? and v.status = 'published' and v.deleted_at is null
       order by v.number`,
      [id],
      sharedContext
    )
    if (!entry || versions.length === 0) {
      return id
    }
    const addresses = ({ slug, locales }: Pick<typeof entry, "slug" | "locales">) => ({
      slug,
      translations: Object.fromEntries(
        Object.entries(locales).map(([locale, slug]) => [locale, { slug }])
      ),
    })
    let rows: OldAddressRow[] = []
    let before: Addresses = NO_ADDRESSES
    for (const version of versions) {
      const now = addresses(version)
      rows = nextOldAddresses(rows, before, now, version.created_at)
      before = now
    }
    rows = nextOldAddresses(
      rows,
      before,
      entry.is_live ? addresses(entry) : NO_ADDRESSES,
      entry.updated_at
    )
    await this.changeOldAddresses_(
      entry,
      (stored) => {
        const known = new Set(stored.map(keyOf))
        return [...stored, ...rows.filter((row) => !known.has(keyOf(row)))]
      },
      sharedContext
    )
    return id
  }

  /** What Medusa should have of an entry, as of one moment. Without a lock. */
  @InjectManager()
  async readTextState(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<TextState> {
    return await this.readTextState_(id, inOneSnapshot(sharedContext))
  }

  @InjectTransactionManager()
  protected async readTextState_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<TextState> {
    const entry = await findEntry(this, id, sharedContext)
    const live = entry ? await this.readLive_(entry, sharedContext) : NOT_LIVE
    return await this.textState_(entry, live, [], sharedContext)
  }

  /**
   * Runs `changeTexts` while nobody else can publish, unpublish or delete the
   * entry, also when it was deleted since. Returns the new `updated_at` of the
   * entry's row when that moved.
   */
  @InjectManager()
  @EmitEvents()
  async changeTexts(
    change: LiveChange,
    changeTexts: ChangeTexts,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Date | null> {
    const row = await this.lockAndChangeTexts_(
      change,
      changeTexts,
      sharedContext
    )
    // Set by the commit.
    return row?.updated_at ?? null
  }

  @InjectTransactionManager()
  protected async lockAndChangeTexts_(
    { entry_id, changed_at, row_ids }: LiveChange,
    changeTexts: ChangeTexts,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<EntryRow | undefined> {
    const entry = await this.lockEntry_(entry_id, sharedContext)
    const live = entry ? await this.readLive_(entry, sharedContext) : NOT_LIVE
    return await this.changeTexts_(
      entry,
      live,
      {
        row_ids,
        isExpected:
          entry !== undefined && timeOf(entry.updated_at) === timeOf(changed_at),
      },
      changeTexts,
      sharedContext
    )
  }

  /**
   * Runs `changeTexts` for a locked entry, and remembers whose texts Medusa has.
   * Returns the entry's row if that was written.
   */
  @InjectTransactionManager()
  protected async changeTexts_(
    entry: EntryRow | undefined,
    live: LiveState,
    { row_ids, isExpected }: { row_ids: string[]; isExpected: boolean },
    changeTexts: ChangeTexts | undefined,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<EntryRow | undefined> {
    if (!changeTexts) {
      return undefined
    }
    const state = await this.textState_(entry, live, row_ids, sharedContext)
    const isWritten = await changeTexts(state, isExpected)
    return isWritten && state.live
      ? await this.entries_.update(
          {
            id: state.live.id,
            texts_version_id: state.live.version_id,
            updated_at: new Date(),
          },
          sharedContext
        )
      : undefined
  }

  @InjectTransactionManager()
  protected async textState_(
    entry: EntryRow | undefined,
    live: LiveState,
    rowIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<TextState> {
    const ids = entry ? translatedRowIds(entry.id, live) : []
    const state: TextState = {
      changed_at: entry?.updated_at ?? null,
      live: null,
      base: null,
      gone_ids: [...new Set(rowIds)].filter((id) => !ids.includes(id)),
    }
    if (!entry || live.published_at === null) {
      return state
    }
    const findVersion = async (filters: object) => {
      const [version] = await this.versions_.list(
        { entry_id: entry.id, status: "published", ...filters },
        { order: { number: "DESC" }, take: 1 },
        sharedContext
      )
      return (
        version && {
          version_id: version.id,
          revision: version.revision,
          content: version.content,
        }
      )
    }
    const current = await findVersion({})
    if (!current) {
      return state
    }
    const { id, type } = entry
    const baseId = live.texts_version_id
    return {
      ...state,
      live: { id, type, type_row_id: typeRowId(type, live), ...current },
      base:
        baseId === null
          ? null
          : baseId === current.version_id
            ? current
            : ((await findVersion({ id: baseId })) ?? null),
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
    for (const [model, table] of this.live_) {
      const found = await table.list(
        {
          entry_id: entry.id,
          ...(model === productModel && productFilter()),
        },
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
    const texts_version_id = entry.texts_version_id ?? null
    return { title, slug, published_at, all_channels, texts_version_id, rows }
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
    const nextRows = await withoutGone(next.rows, sharedContext)
    for (const [model, table] of this.live_) {
      const rows = (nextRows[model] ?? []).map((row) => toRowData(row))
      const kept = new Set(rows.map((row) => row.id))
      const removed = (current[model] ?? []).flatMap((row) =>
        row.id !== undefined && !kept.has(row.id) ? [row.id] : []
      )
      await table.delete(removed, sharedContext)
      await table.upsert(rows, sharedContext)
    }
    return await this.entries_.update(
      {
        id,
        title: next.title,
        slug: next.slug,
        published_at: next.published_at && new Date(next.published_at),
        all_channels: next.all_channels,
        texts_version_id: next.texts_version_id,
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
    input: SaveDraftInput,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousDraft }> {
    const imageIds = await imageIdsOf(input.id, input.content, sharedContext)
    const { entry, history, version, previous, placements } =
      await inTurn(imageIds, () =>
        this.saveDraft_(input, imageIds, sharedContext)
      )
    // Nothing is read after the commit: a failure there could not be undone.
    return {
      entry: toEntry(entry, toDraft(version), history, placements),
      previous,
    }
  }

  @InjectTransactionManager()
  protected async saveDraft_(
    input: SaveDraftInput,
    imageIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    entry: EntryRow
    history: EntryHistory
    version: VersionRow
    previous: PreviousDraft
    placements: PlacementSummary[]
  }> {
    const images = await lockImages(imageIds, sharedContext)
    const draft = await this.lockDraft_(input.id, sharedContext)
    const entry = await findEntry(this, input.id, sharedContext)
    if (!draft || !entry) {
      throw notFound(input.id)
    }
    if (draft.revision !== input.revision) {
      throw new RevisionConflictError(toDraftSummary(draft))
    }

    await this.checkIds_(
      entry,
      input.content,
      draft.content,
      input.restored,
      sharedContext
    )
    const history = await historyOf(input.id, sharedContext)
    const isWritten = await hasWrittenTexts(entry, draft, sharedContext)
    const content = withIds(entry.type, input.content)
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
    await this.writeTranslationCounts_(entry, content, sharedContext)
    await this.writeImageUse_(entry.id, version.id, images, sharedContext)
    return {
      entry,
      history,
      version,
      previous: {
        entry_id: input.id,
        saved_revision: revision,
        // The undo makes a new revision of it, for which it is not used up.
        content: isWritten ? withoutReplaces(draft.content) : draft.content,
        updated_by: draft.updated_by,
      },
      placements: await placementsOf(input.id, sharedContext),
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
    const imageIds = await imageIdsOf(
      previous.entry_id,
      previous.content,
      sharedContext
    )
    await inTurn(imageIds, () =>
      this.undoSaveDraft_(previous, imageIds, sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async undoSaveDraft_(
    previous: PreviousDraft,
    imageIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const images = await lockImages(imageIds, sharedContext)
    const draft = await this.lockDraft_(previous.entry_id, sharedContext)
    const entry = await findEntry(this, previous.entry_id, sharedContext)
    if (!entry || draft?.revision !== previous.saved_revision) {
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
    await this.writeTranslationCounts_(entry, previous.content, sharedContext)
    await this.writeImageUse_(entry.id, draft.id, images, sharedContext)
  }

  /**
   * An entry with its whole draft. Once the draft's texts are in Medusa, it has
   * no `replaces` any more: it would overwrite a later edit in the next revision.
   */
  @InjectManager()
  async retrieveEntry(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<EntryWith<Draft>> {
    return await this.retrieveEntry_(id, inOneSnapshot(sharedContext))
  }

  @InjectTransactionManager()
  protected async retrieveEntry_(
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
    const history = await historyOf(id, sharedContext)
    const placements = await placementsOf(id, sharedContext)
    const draft = toDraft(version)
    return toEntry(
      entry,
      (await hasWrittenTexts(entry, version, sharedContext))
        ? withoutReplaces(draft)
        : draft,
      history,
      placements
    )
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
            "starts_at",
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
   * The draft, or the published version with this number, for someone who may see
   * it before it is live. `undefined` when it is gone, in none of the channels, or
   * of a type with a role, which has no preview.
   * Those of a version that describes a record are the record's: the caller asks
   * Medusa for them before it shows the version.
   */
  @InjectManager()
  async findPreview(
    id: string,
    number: number | null,
    channelIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<PreviewVersion | undefined> {
    return await this.findPreview_(
      id,
      number,
      channelIds,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async findPreview_(
    id: string,
    number: number | null,
    channelIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<PreviewVersion | undefined> {
    const entry = await findEntry(this, id, sharedContext)
    if (!entry) {
      return undefined
    }
    const recordIds = recordIdsOf(entry)
    const { record, role } = contentTypes.get(entry.type) ?? {}
    if (record !== undefined && recordIn(recordIds) === null) {
      // Its channels are those of a record that the caller could not ask for, and
      // its own `null` would mean all.
      return undefined
    }
    if (role !== undefined) {
      // It has no preview, and its placement says its channel, not its `null`.
      return undefined
    }
    const [version] = await this.listStorefrontStudioEntryVersions(
      {
        entry_id: id,
        ...(number === null
          ? { status: "draft" }
          : { status: "published", number }),
      },
      {},
      sharedContext
    )
    if (!version) {
      return undefined
    }
    const content = toDraft(version)
    const { sales_channel_ids } = content
    if (
      sales_channel_ids !== null &&
      !sales_channel_ids.some((channelId) => channelIds.includes(channelId))
    ) {
      return undefined
    }
    const publishedAt =
      number === null ? entry.published_at : version.created_at
    return {
      id,
      type: entry.type,
      ...recordIds,
      published_at: publishedAt && new Date(publishedAt).toISOString(),
      is_homepage: (await findHomepageId(channelIds, sharedContext)) === id,
      content,
    }
  }

  /**
   * A page of the entries that pass the filters, without the content of their
   * drafts but the channels, and the number of entries on all pages. `locales`
   * are the languages that the store has now, besides the original's.
   */
  @InjectManager()
  async listEntries(
    filters: EntryFilters,
    page: { order: EntryOrder; offset: number; limit: number },
    locales: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entries: ListedEntry[]; count: number }> {
    return await this.listEntries_(
      filters,
      page,
      locales,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async listEntries_(
    filters: EntryFilters,
    page: { order: EntryOrder; offset: number; limit: number },
    locales: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entries: ListedEntry[]; count: number }> {
    const { conditions, values } = entryConditions(filters, locales)
    const from = draftsWith(conditions)

    const [{ count }] = await read<{ count: string }>(
      `select count(*) as count ${from}`,
      values,
      sharedContext
    )
    const listing = [...contentTypes.values()].flatMap(({ type, listed }) =>
      listed ? [type] : []
    )
    const rows = await read<
      { id: string; type: string; fields: DraftContent["fields"] | null } & Pick<
        ListedDraft,
        "sales_channel_ids" | "item_count"
      >
    >(
      `select e.id, e.type, v.content->'sales_channel_ids' as sales_channel_ids,
         (
           select sum(jsonb_array_length(value))::int
           from jsonb_each(v.content->'fields')
           where jsonb_typeof(value) = 'array'
         ) as item_count,
         case when e.type = any(${textArray(listing)})
           then v.content->'fields' end as fields ${from}
       order by ${sortedBy[page.order]}, v.id desc limit ? offset ?`,
      [...listing, ...values, page.limit, page.offset],
      sharedContext
    )

    const ids = rows.map(({ id }) => id)
    const entries = await this.listStorefrontStudioEntries(
      { id: ids },
      {},
      sharedContext
    )
    const postCounts = await countPosts(
      entries.flatMap(({ id, type }) => (type === POST_CATEGORY ? [id] : [])),
      sharedContext
    )
    const imageIds = new Map(
      rows.flatMap(({ id, type, fields }): [string, string][] => {
        const imageId = listedImageOf(type, fields)
        return imageId ? [[id, imageId]] : []
      })
    )
    const imageUrls = await urlsOfImages([...imageIds.values()], sharedContext)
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
    const histories = await historiesOf(ids, sharedContext)
    const placements = await placementsByEntry(ids, sharedContext)
    const statuses = await translationStatuses(ids, locales, sharedContext)

    const entryById = new Map(entries.map((entry) => [entry.id, entry]))
    const draftById = new Map(drafts.map((draft) => [draft.entry_id, draft]))
    return {
      count: Number(count),
      entries: rows.flatMap(({ id, sales_channel_ids, item_count, fields }) => {
        const entry = entryById.get(id)
        const draft = draftById.get(id)
        const type = contentTypes.get(entry?.type ?? "")
        const listed = type?.listed ?? []
        return entry && draft
          ? [
              {
                ...toEntry(
                  entry,
                  {
                    ...toDraftSummary(draft),
                    sales_channel_ids,
                    // Chosen entries are a list too, but none of items.
                    item_count:
                      type && listsOf(type).length === 0 ? null : item_count,
                    fields: Object.fromEntries(
                      Object.entries(fields ?? {}).filter(([name]) =>
                        listed.includes(name)
                      )
                    ),
                  },
                  histories.get(id) ?? {},
                  placements.get(id) ?? []
                ),
                translation_status: statuses.get(id) ?? [],
                post_count:
                  entry.type === POST_CATEGORY ? (postCounts.get(id) ?? 0) : null,
                image_url: imageUrls.get(imageIds.get(id) ?? "") ?? null,
              },
            ]
          : []
      }),
    }
  }

  /**
   * The ids of the records of Medusa, such as products, whose entry of the type
   * has one of the statuses. A record can be gone from Medusa already.
   */
  @InjectManager()
  async listRecordIds(
    type: string,
    statuses: EntryMark[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    const { conditions, values } = entryConditions({ type, status: statuses }, [])
    const rows = await read<{ record_id: string }>(
      `select e.record_id ${draftsWith(conditions)} and e.record_id is not null`,
      values,
      sharedContext
    )
    return rows.map(({ record_id }) => record_id)
  }

  /**
   * The entries of a type that describe these records of Medusa, in no order, for
   * those that have one. `locales` is as for `listEntries`.
   */
  @InjectManager()
  async listRecordEntries(
    type: string,
    recordIds: string[],
    locales: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<RecordEntry[]> {
    return await this.listRecordEntries_(
      type,
      recordIds,
      locales,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async listRecordEntries_(
    type: string,
    recordIds: string[],
    locales: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<RecordEntry[]> {
    const { entries } = await this.listEntries_(
      { type, record_id: recordIds },
      { order: "created_at", offset: 0, limit: recordIds.length },
      locales,
      sharedContext
    )
    const ids = entries.map(({ id }) => id)
    // Not the whole content, which has every translation and block.
    const contents = await read<
      { entry_id: string } & Pick<
        RecordEntry["draft"],
        "fields" | "block_types"
      >
    >(
      `select entry_id, content->'fields' as fields,
         jsonb_path_query_array(content, '$.blocks[*].type') as block_types
       from storefront_studio_entry_version
       where entry_id = any(${textArray(ids)}) and status = 'draft'
         and deleted_at is null`,
      ids,
      sharedContext
    )
    const contentById = new Map(
      contents.map(({ entry_id, ...content }) => [entry_id, content])
    )
    return entries.flatMap((entry) => {
      const content = contentById.get(entry.id)
      return content
        ? [{ ...entry, draft: { ...entry.draft, ...content } }]
        : []
    })
  }

  /**
   * The entry of a type that is live at an address in one of the channels, with
   * all its live rows. `locale` is a language of the store, or `null` for the
   * original. An address counts only in its own language. Refused when the
   * channels have more than one entry there.
   */
  @InjectManager()
  async findLiveEntry(
    type: string,
    slug: string,
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    return await this.findLiveEntry_(
      type,
      slug,
      channelIds,
      locale,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async findLiveEntry_(
    type: string,
    slug: string,
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    // PostgreSQL would fail on them, and no entry can have them.
    if (!isStorableText(type) || !isStorableText(slug)) {
      return undefined
    }
    const id = await findLiveAddress(
      type,
      slug,
      channelIds,
      locale,
      sharedContext
    )
    const homepageId = await findHomepageId(channelIds, sharedContext)
    return await this.readLiveEntry_(
      id,
      homepageId,
      locale,
      sharedContext
    )
  }

  /**
   * Whether an entry is live at the address in one of the channels. The rest is as
   * for `findLiveEntry`.
   */
  @InjectManager()
  async isLiveAt(
    type: string,
    slug: string,
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    const id = await findLiveAddress(
      type,
      slug,
      channelIds,
      locale,
      sharedContext
    )
    return id !== undefined
  }

  /**
   * The id of the entry that had this address before, in the language or in the
   * original, and is live now in one of the channels and in the language. Of
   * several, the one that left it last. `undefined` when an entry is live at the
   * address now. The rest is as for `findLiveEntry`.
   */
  @InjectManager()
  async findMovedEntryId(
    type: string,
    slug: string,
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | undefined> {
    return await this.findMovedEntryId_(
      type,
      slug,
      channelIds,
      locale,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async findMovedEntryId_(
    type: string,
    slug: string,
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | undefined> {
    // PostgreSQL would fail on them, and no entry can have them.
    if (!isStorableText(type) || !isStorableText(slug)) {
      return undefined
    }
    if (
      (await findLiveAddress(type, slug, channelIds, locale, sharedContext)) !==
      undefined
    ) {
      return undefined
    }
    // No language has an empty code, so the original finds no row of one.
    const [found] = await read<{ id: string }>(
      `select e.id from storefront_studio_old_address a
       join storefront_studio_entry e
         on e.id = a.entry_id and e.deleted_at is null
       where a.slug = ? and (a.locale is null or a.locale = ?)
         and a.deleted_at is null
         and e.type = ? and e.published_at is not null
         and ${isInChannels(channelIds)}
         and not exists (
           select 1 from storefront_studio_entry_locale l
           where l.entry_id = e.id and l.locale = ? and not l.is_enabled
             and l.deleted_at is null
         )
       order by a.stopped_at desc, e.id limit 1`,
      [slug, locale ?? "", type, ...channelIds, locale ?? ""],
      sharedContext
    )
    return found?.id
  }

  /**
   * The entry with this id, if it is live in one of the channels, with all its live
   * rows. `locale` is as for `findLiveEntry`. One that is off in the language is
   * there only when it is the homepage, in the original. For an entry that describes
   * a record, the caller asks Medusa whether visitors may see the record.
   */
  @InjectManager()
  async findLiveEntryById(
    id: string,
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    return await this.findLiveEntryById_(
      id,
      channelIds,
      locale,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async findLiveEntryById_(
    id: string,
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    // PostgreSQL would fail on it, and no entry can have it.
    if (!isStorableText(id)) {
      return undefined
    }
    const [found] = await read<{ id: string }>(
      `select e.id from storefront_studio_entry e
       where e.id = ? and e.deleted_at is null and ${isInChannels(channelIds)}`,
      [id, ...channelIds],
      sharedContext
    )
    const entry = await this.readLiveEntry_(
      found?.id,
      await findHomepageId(channelIds, sharedContext),
      locale,
      sharedContext
    )
    return entry && (entry.locale === locale || entry.is_homepage)
      ? entry
      : undefined
  }

  /**
   * The live entry that describes this record of Medusa, with all its live rows.
   * `locale` is as for `findLiveEntry`. Whether visitors may see the record is not
   * known here: the caller asks Medusa.
   */
  @InjectManager()
  async findLiveRecordEntry(
    type: string,
    recordId: string,
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    return await this.findLiveRecordEntry_(
      type,
      recordId,
      locale,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async findLiveRecordEntry_(
    type: string,
    recordId: string,
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    // PostgreSQL would fail on it, and no entry can have it.
    if (!isStorableText(recordId)) {
      return undefined
    }
    // Only a page is ever a homepage.
    const entry = await this.readLiveEntry_(
      await findRecordEntry(type, recordId, sharedContext),
      undefined,
      locale,
      sharedContext
    )
    // One that is off in the language comes back in the original.
    return entry?.locale === locale ? entry : undefined
  }

  /**
   * The homepage of a channel, with all its live rows: the channel's own, or
   * else the default one. Several channels have only the default one. One that is
   * off in the language is there in the original.
   */
  @InjectManager()
  async findHomepage(
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    return await this.findHomepage_(
      channelIds,
      locale,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async findHomepage_(
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    const homepageId = await findHomepageId(channelIds, sharedContext)
    if (homepageId === undefined) {
      return undefined
    }
    // A placement should not lead outside its channel. If one ever does, the
    // page stays hidden, as it is at its own address.
    const [found] = await read<{ id: string }>(
      `select e.id from storefront_studio_entry e
       where e.id = ? and e.deleted_at is null and ${isInChannels(channelIds)}`,
      [homepageId, ...channelIds],
      sharedContext
    )
    return await this.readLiveEntry_(
      found?.id,
      homepageId,
      locale,
      sharedContext
    )
  }

  /**
   * The live entry of a type with a role, with all its live rows: the channel's
   * own when that is live, or else the default one, for a type
   * with places the one for that place. Unlike a homepage's, its
   * placement is there before the first publish. Several channels have only the
   * default one. One that is off in the language is there in the original.
   */
  @InjectManager()
  async findLiveRoleEntry(
    type: string,
    channelIds: string[],
    locale: string | null,
    place: string | null = null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    return await this.findLiveRoleEntry_(
      type,
      channelIds,
      locale,
      place,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async findLiveRoleEntry_(
    type: string,
    channelIds: string[],
    locale: string | null,
    place: string | null = null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    // PostgreSQL would fail on it, and no placement can have it.
    const role = isStorableText(place ?? "")
      ? slotOf(type, null, place)?.role
      : undefined
    if (role === undefined) {
      return undefined
    }
    const single = singleChannel(channelIds)
    const [found] = await read<{ id: string }>(
      `select e.id from storefront_studio_placement p
       join storefront_studio_entry e
         on e.id = p.entry_id and e.deleted_at is null
       where p.role = ? and p.deleted_at is null and e.published_at is not null
         and (p.sales_channel_id is null
           or p.sales_channel_id = any(${textArray(single)}))
       order by p.sales_channel_id nulls last limit 1`,
      [role, ...single],
      sharedContext
    )
    // Only a page is ever a homepage.
    return await this.readLiveEntry_(
      found?.id,
      undefined,
      locale,
      sharedContext
    )
  }

  /** `undefined` when there is no such entry, or when it is not live. */
  @InjectTransactionManager()
  protected async readLiveEntry_(
    id: string | undefined,
    homepageId: string | undefined,
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveEntry | undefined> {
    const entry =
      id === undefined ? undefined : await findEntry(this, id, sharedContext)
    if (!entry) {
      return undefined
    }
    const { rows } = await this.readLive_(entry, sharedContext)
    return toLiveEntry(entry, rows, homepageId, locale)
  }

  /**
   * A page of a type's entries that are live in one of the channels and in the
   * language, each once and without its blocks, the last published first, and
   * their number on all pages. `locale` is as for `findLiveEntry`.
   * Posts come in the order of their dates, the newest first, and with `category`
   * only those in the category that is live at that address. `undefined` when none
   * is.
   */
  @InjectManager()
  async listLiveEntries(
    type: string,
    channelIds: string[],
    locale: string | null,
    page: { offset: number; limit: number; category?: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entries: LiveEntry[]; count: number } | undefined> {
    return await this.listLiveEntries_(
      type,
      channelIds,
      locale,
      page,
      inOneSnapshot(sharedContext)
    )
  }

  @InjectTransactionManager()
  protected async listLiveEntries_(
    type: string,
    channelIds: string[],
    locale: string | null,
    page: { offset: number; limit: number; category?: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entries: LiveEntry[]; count: number } | undefined> {
    const definition = contentTypes.get(type)
    if (!definition) {
      return { entries: [], count: 0 }
    }
    const isPosts = type === POST
    const category =
      page.category === undefined
        ? undefined
        : await this.findLiveEntry_(
            POST_CATEGORY,
            page.category,
            channelIds,
            locale,
            sharedContext
          )
    if (page.category !== undefined && (!isPosts || !category)) {
      return undefined
    }
    const isOn =
      locale === null
        ? ""
        : `and not exists (
             select 1 from storefront_studio_entry_locale l
             where l.entry_id = e.id and l.locale = ? and not l.is_enabled
               and l.deleted_at is null
           )`
    const from = `from storefront_studio_entry e
      ${
        isPosts
          ? `join storefront_studio_post p
               on p.entry_id = e.id and p.deleted_at is null`
          : ""
      }
      where e.type = ? and e.published_at is not null and e.deleted_at is null
        and ${isInChannels(channelIds)} ${isOn}
        ${
          category
            ? `and exists (
                 select 1 from storefront_studio_post_in_category c
                 where c.entry_id = e.id and c.category_id = ?
                   and c.deleted_at is null
               )`
            : ""
        }`
    const values = [
      type,
      ...channelIds,
      ...(locale === null ? [] : [locale]),
      ...(category ? [category.id] : []),
    ]
    const [{ count }] = await read<{ count: string }>(
      `select count(*) as count ${from}`,
      values,
      sharedContext
    )
    const found = await read<{ id: string }>(
      `select e.id ${from}
       order by ${isPosts ? "p.date" : "e.published_at"} desc, e.id desc
       limit ? offset ?`,
      [...values, page.limit, page.offset],
      sharedContext
    )

    const ids = found.map(({ id }) => id)
    const entries = await this.listStorefrontStudioEntries(
      { id: ids },
      {},
      sharedContext
    )
    // All of an entry but its blocks.
    const shown = [
      definition.model,
      ...listsOf(definition).map(([, list]) => list.model),
      ...joinsOf(definition).map(([, join]) => join.model),
      productModel,
      localeModel,
    ]
    const rowsByEntry = new Map<unknown, LiveRows>(
      ids.map((id) => [
        id,
        Object.fromEntries(shown.map((model): [string, LiveRow[]] => [model, []])),
      ])
    )
    for (const model of shown) {
      const rows = await this.live_
        .get(model)
        ?.list(
          {
            entry_id: ids,
            ...(model === productModel && productFilter(definition)),
          },
          {},
          sharedContext
        )
      rows?.forEach((row) => rowsByEntry.get(row.entry_id)?.[model].push(row))
    }
    const homepageId = await findHomepageId(channelIds, sharedContext)
    const entryById = new Map(entries.map((entry) => [entry.id, entry]))
    return {
      count: Number(count),
      entries: ids.flatMap((id) => {
        const entry = entryById.get(id)
        const rows = rowsByEntry.get(id)
        const live = entry && rows && toLiveEntry(entry, rows, homepageId, locale)
        return live ?? []
      }),
    }
  }

  /**
   * Takes a product that is deleted in Medusa out of everything that is live, unless
   * `isThere` finds it again. Drafts and versions keep it. Returns the ids of the
   * entries that had it. One entry at a time, as a publish of each could wait for it.
   */
  @InjectManager()
  async removeProduct(
    productId: string,
    isThere: () => Promise<boolean>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    const found = await read<{ entry_id: string }>(
      `select distinct entry_id from storefront_studio_product_in_entry
       where product_id = ? and deleted_at is null order by entry_id`,
      [productId],
      sharedContext
    )
    const removed: string[] = []
    for (const { entry_id } of found) {
      const isRemoved = await inTurn([entry_id], () =>
        this.removeProductFrom(entry_id, productId, isThere)
      )
      if (isRemoved) {
        removed.push(entry_id)
      }
    }
    return removed
  }

  /** The same for one entry. `false` when it is there again. */
  @InjectManager()
  @EmitEvents()
  async removeProductFrom(
    entryId: string,
    productId: string,
    isThere: () => Promise<boolean>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await this.removeProductFrom_(
      entryId,
      productId,
      isThere,
      sharedContext
    )
  }

  @InjectTransactionManager()
  protected async removeProductFrom_(
    entryId: string,
    productId: string,
    isThere: () => Promise<boolean>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    await this.lockEntry_(entryId, sharedContext)
    if (await isThere()) {
      return false
    }
    await this.ownTable_(productModel).delete(
      { entry_id: entryId, product_id: productId },
      sharedContext
    )
    return true
  }

  /**
   * The content of a sales channel's own entry that copies the draft of the default
   * one. `undefined` when there is no default.
   */
  @InjectManager()
  async copyDefault(
    type: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<DraftContent | undefined> {
    const slot = slotOf(type, null)
    const id = slot && (await this.findPlacedEntryId(slot, sharedContext))
    if (id === undefined) {
      return undefined
    }
    const { draft } = await this.retrieveEntry(id, sharedContext)
    return copyOf(type, draft)
  }

  /**
   * The content of a new entry that copies the draft of another one of the type.
   * `undefined` when there is no such entry.
   */
  @InjectManager()
  async copyOther(
    type: string,
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<DraftContent | undefined> {
    const [found] = isStorableText(id)
      ? await read<{ id: string }>(
          `select id from storefront_studio_entry
           where id = ? and type = ? and deleted_at is null`,
          [id, type],
          sharedContext
        )
      : []
    if (!found) {
      return undefined
    }
    const { draft } = await this.retrieveEntry(id, sharedContext)
    return copyOf(type, draft)
  }

  /** The content of a new entry that duplicates this one's draft. */
  @InjectManager()
  async copyContent(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ type: string; content: DraftContent }> {
    const { type, draft: current } = await this.retrieveEntry(id, sharedContext)
    const definition = contentTypes.get(type)
    if (!definition) {
      // Nobody knows its images and its lists, which the copy would lose.
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `There is no content type "${type}" any more, so this cannot be duplicated.`
      )
    }
    if (definition.record !== undefined) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `This belongs to one ${definition.record}, which has no second one, so it cannot be duplicated.`
      )
    }
    if (definition.role !== undefined) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "There can be only one of these in each place, so it cannot be duplicated."
      )
    }
    const draft = copyOf(type, current)
    // The addresses in every language together: an entry without one of its own
    // in a language has the original's there.
    const found = await read<{ slug: string }>(
      `select slug from (
         select e.type, v.slug from storefront_studio_entry_version v
           join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
           where v.status = 'draft' and v.deleted_at is null
         union
         select e.type, t.value->>'slug' from storefront_studio_entry_version v
           join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
           cross join jsonb_each(v.content->'translations') t
           where v.status = 'draft' and v.deleted_at is null
         union
         select type, slug from storefront_studio_entry where deleted_at is null
         union
         select e.type, l.slug from storefront_studio_entry_locale l
           join storefront_studio_entry e on e.id = l.entry_id and e.deleted_at is null
           where l.deleted_at is null
       ) addresses
       where type = ? and slug like '%-copy%'`,
      [type],
      sharedContext
    )
    const taken = new Set(found.map(({ slug }) => slug))
    const title =
      draft.title === "" || draft.title.endsWith(" (copy)")
        ? draft.title
        : `${draft.title} (copy)`
    return {
      type,
      content: {
        ...draft,
        title,
        slug: copySlug(draft.slug, taken),
        translations: Object.fromEntries(
          Object.entries(draft.translations).map(([locale, translation]) => [
            locale,
            {
              ...translation,
              slug: copySlug(translation.slug, taken),
              // The copy's new title must not make this one out of date.
              ...(translation.title?.original === draft.title && {
                title: { ...translation.title, original: title },
              }),
            },
          ])
        ),
      },
    }
  }

  /**
   * Why publishing would be refused: an address that another live entry has in
   * the same language and in one of the channels.
   */
  @InjectManager()
  async checkAddresses(
    entry: EntryAddresses,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ContentError[]> {
    const taken = await takenLanguages(entry, sharedContext)
    return taken.map(({ locale, used_by }): ContentError => {
      if (locale === null) {
        return {
          path: "slug",
          code: "slug_in_use",
          message: `The address "${entry.slug}" is already in use.`,
          used_by,
        }
      }
      const message = `The address "${addressIn(entry, locale)}" is already in use in the language "${locale}".`
      return {
        path: `translations.${locale}.slug`,
        code: "slug_in_use",
        message: entry.translations[locale]?.slug
          ? message
          : `${message} Give this language an address of its own.`,
        used_by,
      }
    })
  }

  /**
   * A page of placements, by role with the default first, and the number of
   * placements on all pages.
   */
  @InjectManager()
  async listPlacements(
    page: { offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ placements: Placement[]; count: number }> {
    const from = "from storefront_studio_placement where deleted_at is null"
    const [{ count }] = await read<{ count: string }>(
      `select count(*) as count ${from}`,
      [],
      sharedContext
    )
    const placements = await read<Placement>(
      `select id, role, sales_channel_id, entry_id ${from}
       order by role, sales_channel_id nulls first limit ? offset ?`,
      [page.limit, page.offset],
      sharedContext
    )
    return { placements, count: Number(count) }
  }

  /**
   * Uses an entry in a role, at once, in place of the one that was used there.
   * Whether the sales channel exists must have been checked.
   */
  @InjectManager()
  @EmitEvents()
  async setPlacement(
    input: PlacementSlot & { entry_id: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ placement: Placement; previous: PreviousPlacement }> {
    const { row, replaced } = await inTurn([input.entry_id], () =>
      this.setPlacement_(input, sharedContext)
    )
    const placement = toPlacement(row)
    return {
      placement,
      previous: {
        role: placement.role,
        sales_channel_id: placement.sales_channel_id,
        // Set by the commit.
        changed_at: row.updated_at,
        placement: replaced,
      },
    }
  }

  @InjectTransactionManager()
  protected async setPlacement_(
    input: PlacementSlot & { entry_id: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ row: PlacementRow; replaced: Placement | null }> {
    const { role, sales_channel_id, entry_id } = input
    refuseRoleOfType(role)
    if (!placementRoles.has(role)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `There is no role "${role}".`
      )
    }
    const entry = await this.lockEntry_(entry_id, sharedContext)
    if (!entry) {
      throw notFound(entry_id)
    }
    const problem = await placementProblem(entry, input, sharedContext)
    if (problem !== undefined) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, problem)
    }

    await lockSlots([input], sharedContext)
    const current = await this.findPlacement_(input, sharedContext)
    // A copy, because the write can change the row that was found.
    const replaced = current ? toPlacement(current) : null
    // Another entry gets a new id, so that a removal with the old id, from an
    // outdated list, does not remove what someone else has set since.
    const id = replaced?.entry_id === entry_id ? replaced.id : undefined
    const row = await this.writePlacement_(
      { id, role, sales_channel_id, entry_id },
      current,
      sharedContext
    )
    return { row, replaced }
  }

  /**
   * Removes a channel's own placement, so that the default takes over. The
   * default itself can only be replaced.
   */
  @InjectManager()
  @EmitEvents()
  async removePlacement(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Placement> {
    return await this.removePlacement_(id, sharedContext)
  }

  @InjectTransactionManager()
  protected async removePlacement_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Placement> {
    const find = () => findPlacements("id = ?", [id], sharedContext)
    const found = await find()
    found.forEach(({ role }) => refuseRoleOfType(role))
    if (found.some(isDefaultSlot)) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The default can be replaced but not removed."
      )
    }
    await lockSlots(found, sharedContext)
    // Again, because it can have been replaced or removed before the lock.
    const [removed] = await this.deletePlacements_(await find(), sharedContext)
    if (!removed) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `There is no placement with the id "${id}".`
      )
    }
    return removed
  }

  /**
   * Removes everything that is placed in a channel, but no placement that is made
   * and deleted with its entry.
   */
  @InjectManager()
  @EmitEvents()
  async removeChannelPlacements(
    channelId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Placement[]> {
    return await this.removeChannelPlacements_(channelId, sharedContext)
  }

  @InjectTransactionManager()
  protected async removeChannelPlacements_(
    channelId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Placement[]> {
    const find = async () =>
      (
        await findPlacements("sales_channel_id = ?", [channelId], sharedContext)
      ).filter(({ role }) => !isRoleOfType(role))
    const found = await find()
    await lockSlots(found, sharedContext)
    // Again, because one that was replaced before the lock has a new id. Only
    // the roles that were found are locked.
    const roles = new Set(found.map(({ role }) => role))
    return await this.deletePlacements_(
      (await find()).filter(({ role }) => roles.has(role)),
      sharedContext
    )
  }

  /**
   * The roles in which a channel has an entry of its own that is made for it, such
   * as its settings, also of a place that is not in the options any more.
   */
  @InjectManager()
  async listOwnRoles(
    channelId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    const placements = await findPlacements(
      "sales_channel_id = ?",
      [channelId],
      sharedContext
    )
    return placements.flatMap(({ role }) => (isRoleOfType(role) ? [role] : []))
  }

  /** Deletes placements that were read under the lock on their slots. */
  @InjectTransactionManager()
  protected async deletePlacements_(
    placements: Placement[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Placement[]> {
    await this.placements_.delete(
      placements.map(({ id }) => id),
      sharedContext
    )
    return placements
  }

  /**
   * Undoes a change to a placement, unless it was changed again since. The old
   * one gets its old id back. When its entry can no longer be used there, the
   * change stays: a placement never leads to an entry that is offline or outside
   * the channel.
   */
  @InjectManager()
  @EmitEvents()
  async undoPlacementChange(
    previous: PreviousPlacement,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const undo = () => this.undoPlacementChange_(previous, sharedContext)
    await (previous.placement
      ? inTurn([previous.placement.entry_id], undo)
      : undo())
  }

  @InjectTransactionManager()
  protected async undoPlacementChange_(
    previous: PreviousPlacement,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const { changed_at, placement: old } = previous
    // Before the lock on the role and channel, as when a placement is set.
    const entry = old && (await this.lockEntry_(old.entry_id, sharedContext))
    await lockSlots([previous], sharedContext)
    const current = await this.findPlacement_(previous, sharedContext)
    if (timeOf(current?.updated_at) !== timeOf(changed_at)) {
      return
    }

    if (!old) {
      if (current) {
        await this.placements_.delete(current.id, sharedContext)
      }
      return
    }
    const problem = entry
      ? await placementProblem(entry, old, sharedContext)
      : "It was deleted."
    if (problem !== undefined) {
      this.logger_.warn(
        `The entry "${old.entry_id}" is not put back as ${describeSlot(old)}, although the change is undone. ${problem}`
      )
      return
    }
    await this.writePlacement_(old, current, sharedContext)
  }

  /**
   * Writes a placement of a locked entry, under the lock on its slot, in place of
   * the current one there. Without an `id` it gets a new one.
   */
  @InjectTransactionManager()
  protected async writePlacement_(
    placement: Omit<Placement, "id"> & { id?: string },
    current: PlacementRow | undefined,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<PlacementRow> {
    if (current && current.id !== placement.id) {
      // Runs at once, and the write below on the commit: the unique indexes
      // never see two.
      await this.placements_.delete(current.id, sharedContext)
    }
    // The time also when nothing else changes: someone wants this placement now,
    // and the undo of an earlier change has to see that.
    return await this.placements_.upsert(
      { ...placement, updated_at: new Date() },
      sharedContext
    )
  }

  @InjectTransactionManager()
  protected async findPlacement_(
    { role, sales_channel_id }: PlacementSlot,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<PlacementRow | undefined> {
    const [row] = await this.placements_.list(
      { role, sales_channel_id },
      {},
      sharedContext
    )
    return row
  }

  /**
   * A page of the redirects that pass the filters, and the number of redirects on
   * all pages.
   */
  @InjectManager()
  async listRedirects(
    filters: RedirectFilters,
    page: { order: RedirectOrder; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ redirects: Redirect[]; count: number }> {
    const { rows, count } = await this.readPage_<RedirectRow>(
      "r.*",
      redirectsPassing(filters),
      { ...page, order: redirectsSortedBy[page.order] },
      inOneSnapshot(sharedContext)
    )
    return { redirects: rows.map(toRedirect), count }
  }

  /** As `listRedirects`, but only their ids, so that a page can be much larger. */
  @InjectManager()
  async listRedirectIds(
    filters: RedirectFilters,
    page: { order: RedirectOrder; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ ids: string[]; count: number }> {
    const { rows, count } = await this.readPage_<{ id: string }>(
      "r.id",
      redirectsPassing(filters),
      { ...page, order: redirectsSortedBy[page.order] },
      inOneSnapshot(sharedContext)
    )
    return { ids: rows.map(({ id }) => id), count }
  }

  /** A page of what is selected, and the number of rows on all pages. */
  @InjectTransactionManager()
  protected async readPage_<Row>(
    columns: string,
    { from, values }: Selection,
    { order, offset, limit }: { order: string; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ rows: Row[]; count: number }> {
    const [{ count }] = await read<{ count: string }>(
      `select count(*) as count ${from}`,
      values,
      sharedContext
    )
    const rows = await read<Row>(
      `select ${columns} ${from} order by ${order} limit ? offset ?`,
      [...values, limit, offset],
      sharedContext
    )
    return { rows, count: Number(count) }
  }

  /** `undefined` when there is none, or none any more. */
  @InjectManager()
  async findRedirect(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Redirect | undefined> {
    // PostgreSQL would fail on it, and no redirect can have it.
    if (!isStorableText(id)) {
      return undefined
    }
    const [row] = await read<RedirectRow>(
      `select * from storefront_studio_redirect
       where id = ? and deleted_at is null`,
      [id],
      sharedContext
    )
    return row && toRedirect(row)
  }

  /** The ids of the redirects that are only for this channel. */
  @InjectManager()
  async listChannelRedirectIds(
    channelId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    const rows = await read<{ id: string }>(
      `select id from storefront_studio_redirect
       where sales_channel_id = ? and deleted_at is null`,
      [channelId],
      sharedContext
    )
    return rows.map(({ id }) => id)
  }

  /**
   * The redirect for visitors of these channels who open the address. As with
   * placements, those of a channel count only for a request with that channel alone.
   * `undefined` when there is none, and when it would send them around in a circle:
   * that can come from a redirect that was changed or deleted since, and hid another.
   */
  @InjectManager()
  async findRedirectFrom(
    address: Address,
    channelIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<StoredRedirect | undefined> {
    const [channelId = null] = singleChannel(channelIds)
    const seen = new Map<string, StoredRedirect>()
    let next: Address | null = address
    while (next !== null) {
      const parameters: string[] = next.query.split("&")
      const redirects: StoredRedirect[] = await read<StoredRedirect>(
        // Old shops have thousands of pages at one path.
        `select ${redirectColumns} from storefront_studio_redirect
         where path = ? and deleted_at is null
           and string_to_array(query, '&') <@ ${textArray(parameters)}`,
        [next.path, ...parameters],
        sharedContext
      )
      const found = pickRedirect(redirects, next.query, channelId)
      if (!found) {
        break
      }
      if (seen.has(found.id)) {
        return undefined
      }
      seen.set(found.id, found)
      next = ownAddress(
        found.url,
        this.options_.storefronts,
        channelId
      )
    }
    const [first] = seen.values()
    return first
  }

  /**
   * Adds redirects that were checked by themselves. Fails when one of them does not
   * go together with the others, and adds none then.
   */
  @InjectManager()
  @EmitEvents()
  async createRedirects(
    input: NewRedirect[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Redirect[]> {
    const rows = await this.createRedirects_(input, sharedContext)
    // After the commit, which sets the times.
    return rows.map(toRedirect)
  }

  @InjectTransactionManager()
  protected async createRedirects_(
    input: NewRedirect[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<RedirectRow[]> {
    const before = await lockRedirects(sharedContext)
    const added = input.map((redirect) => ({
      id: generateEntityId(undefined, REDIRECT_ID_PREFIX),
      ...redirect,
    }))
    this.refuseConflicts_(added, before)
    return await this.redirects_.create(added, sharedContext)
  }

  /** Changes redirects, as `createRedirects` adds them. Also returns the old ones. */
  @InjectManager()
  @EmitEvents()
  async updateRedirects(
    changes: RedirectChange[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ redirects: Redirect[]; previous: PreviousRedirect[] }> {
    const { rows, previous } = await this.updateRedirects_(
      changes,
      sharedContext
    )
    return { redirects: rows.map(toRedirect), previous }
  }

  @InjectTransactionManager()
  protected async updateRedirects_(
    changes: RedirectChange[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ rows: RedirectRow[]; previous: PreviousRedirect[] }> {
    const before = await lockRedirects(sharedContext)
    const byId = new Map(before.map((redirect) => [redirect.id, redirect]))
    if (new Set(changes.map(({ id }) => id)).size < changes.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "A redirect can be changed only once at the same time."
      )
    }
    const previous = changes.map(({ id }) => {
      const redirect = byId.get(id)
      if (!redirect) {
        throw redirectNotFound(id)
      }
      return redirect
    })
    const changed = changes.map((change, index) => ({
      ...previous[index],
      ...change,
    }))
    this.refuseConflicts_(changed, before)
    const rows = await this.redirects_.update(
      changed.map((redirect) => ({ ...redirect, updated_at: new Date() })),
      sharedContext
    )
    return { rows, previous }
  }

  /** What an import of these redirects would do now. It changes nothing. */
  @InjectManager()
  async previewRedirectImport(
    redirects: ImportedRedirect[],
    others: LeftOut[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImportSummary> {
    const before = await readRedirects(sharedContext)
    return summaryOf(this.planImport_(redirects, before), others)
  }

  /**
   * Adds the redirects of a file, and changes those that are there with the same
   * address and channel. What does not go together is left out.
   */
  @InjectManager()
  @EmitEvents()
  async importRedirects(
    redirects: ImportedRedirect[],
    others: LeftOut[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    summary: ImportSummary
    created: Redirect[]
    updated: Redirect[]
    previous: PreviousRedirect[]
  }> {
    const { plan, created, updated, previous } = await this.importRedirects_(
      redirects,
      sharedContext
    )
    return {
      summary: summaryOf(plan, others),
      created: created.map(toRedirect),
      updated: updated.map(toRedirect),
      previous,
    }
  }

  @InjectTransactionManager()
  protected async importRedirects_(
    redirects: ImportedRedirect[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{
    plan: ImportPlan
    created: RedirectRow[]
    updated: RedirectRow[]
    previous: PreviousRedirect[]
  }> {
    const before = await lockRedirects(sharedContext)
    const plan = this.planImport_(redirects, before)
    const changedIds = new Set(plan.updated.map(({ id }) => id))
    return {
      plan,
      created:
        plan.created.length > 0
          ? await this.redirects_.create(plan.created, sharedContext)
          : [],
      updated:
        plan.updated.length > 0
          ? await this.redirects_.update(
              plan.updated.map((row) => ({ ...row, updated_at: new Date() })),
              sharedContext
            )
          : [],
      previous: before.filter(({ id }) => changedIds.has(id)),
    }
  }

  protected planImport_(
    redirects: ImportedRedirect[],
    before: StoredRedirect[]
  ): ImportPlan {
    return planImport(redirects, before, this.options_.storefronts, () =>
      generateEntityId(undefined, REDIRECT_ID_PREFIX)
    )
  }

  /** Deletes redirects for good, and returns them. */
  @InjectManager()
  @EmitEvents()
  async deleteRedirects(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<PreviousRedirect[]> {
    return await this.deleteRedirects_(ids, sharedContext)
  }

  @InjectTransactionManager()
  protected async deleteRedirects_(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<PreviousRedirect[]> {
    const before = await lockRedirects(sharedContext)
    const byId = new Map(before.map((redirect) => [redirect.id, redirect]))
    const deleted = [...new Set(ids)].map((id) => {
      const redirect = byId.get(id)
      if (!redirect) {
        throw redirectNotFound(id)
      }
      return redirect
    })
    await this.redirects_.delete(
      deleted.map(({ id }) => id),
      sharedContext
    )
    return deleted
  }

  /**
   * Undoes a change, except for redirects that were changed again since. `left` is
   * what the change left: none of a delete. `previous` is what was there before:
   * none of a create. One that does not go together with the others any more is not
   * put back.
   */
  @InjectManager()
  @EmitEvents()
  async undoRedirectChange(
    change: { left: Redirect[]; previous: PreviousRedirect[] },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.undoRedirectChange_(change, sharedContext)
  }

  @InjectTransactionManager()
  protected async undoRedirectChange_(
    { left, previous }: { left: Redirect[]; previous: PreviousRedirect[] },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const before = await lockRedirects(sharedContext)
    const nowById = new Map(before.map((redirect) => [redirect.id, redirect]))
    const leftById = new Map(left.map((redirect) => [redirect.id, redirect]))
    const isUntouched = (id: string) =>
      timeOf(nowById.get(id)?.updated_at) ===
      timeOf(leftById.get(id)?.updated_at)

    const previousIds = new Set(previous.map(({ id }) => id))
    const added = left.flatMap(({ id }) =>
      !previousIds.has(id) && nowById.has(id) && isUntouched(id) ? [id] : []
    )
    if (added.length > 0) {
      await this.redirects_.delete(added, sharedContext)
    }

    const wanted = previous.filter(({ id }) => isUntouched(id))
    const conflicts = new Map(
      findConflicts(wanted, before, this.options_.storefronts).map((error) => [
        error.index,
        error.message,
      ])
    )
    const putBack = wanted.filter((redirect, index) => {
      const problem = conflicts.get(index)
      if (problem !== undefined) {
        this.logger_.warn(
          `The redirect from "${wholeAddress(redirect)}" is not put back, although the change is undone. ${problem}`
        )
      }
      return problem === undefined
    })
    if (putBack.length > 0) {
      await this.redirects_.upsert(
        putBack.map(({ created_at, ...redirect }) => ({
          ...redirect,
          created_at: new Date(created_at),
          updated_at: new Date(),
        })),
        sharedContext
      )
    }
  }

  protected refuseConflicts_(
    changed: StoredRedirect[],
    before: StoredRedirect[]
  ): void {
    const errors = findConflicts(changed, before, this.options_.storefronts)
    if (errors.length > 0) {
      throw new InvalidRedirectsError(errors)
    }
  }

  /**
   * Stores what a visitor sent. It must have been checked. Returns its id, or
   * refuses it when the form is at the limit of the option `forms`.
   */
  @InjectManager()
  @EmitEvents()
  async addFormMessage(
    input: NewFormMessage,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string> {
    return await this.addFormMessage_(input, sharedContext)
  }

  @InjectTransactionManager()
  protected async addFormMessage_(
    input: NewFormMessage,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string> {
    await refuseTooManyMessages(
      input.block_id,
      this.options_.forms.maxPerHour,
      sharedContext
    )
    const { id } = await this.formMessages_.create(
      // In the form that a search looks for, as the visitor's texts are.
      { ...input, entry_title: input.entry_title.normalize("NFC") },
      sharedContext
    )
    return id
  }

  /**
   * A page of the messages that pass the filters, and the number of messages on
   * all pages.
   */
  @InjectManager()
  async listFormMessages(
    filters: FormMessageFilters,
    page: { order: FormMessageOrder; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ form_messages: FormMessage[]; count: number }> {
    const { rows, count } = await this.readPage_<FormMessageRow>(
      "m.*",
      formMessagesPassing(filters),
      { ...page, order: formMessagesSortedBy[page.order] },
      inOneSnapshot(sharedContext)
    )
    return { form_messages: rows.map(toFormMessage), count }
  }

  /** As `listFormMessages`, but only their ids, so that a page can be much larger. */
  @InjectManager()
  async listFormMessageIds(
    filters: FormMessageFilters,
    page: { order: FormMessageOrder; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ ids: string[]; count: number }> {
    const { rows, count } = await this.readPage_<{ id: string }>(
      "m.id",
      formMessagesPassing(filters),
      { ...page, order: formMessagesSortedBy[page.order] },
      inOneSnapshot(sharedContext)
    )
    return { ids: rows.map(({ id }) => id), count }
  }

  /** `undefined` when there is none, or none any more. */
  @InjectManager()
  async findFormMessage(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FormMessage | undefined> {
    // PostgreSQL would fail on it, and no message can have it.
    if (!isStorableText(id)) {
      return undefined
    }
    const [row] = await read<FormMessageRow>(
      `select * from storefront_studio_form_submission
       where id = ? and deleted_at is null`,
      [id],
      sharedContext
    )
    return row && toFormMessage(row)
  }

  /** Deletes a message for good. Returns whether there was one. */
  @InjectManager()
  @EmitEvents()
  async deleteFormMessage(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await this.deleteFormMessage_(id, sharedContext)
  }

  @InjectTransactionManager()
  protected async deleteFormMessage_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    const [found] = await lockFormMessages([id], sharedContext)
    if (!found) {
      return false
    }
    await this.formMessages_.delete(id, sharedContext)
    return true
  }

  /** Deletes messages for good, all or none. Returns their ids. */
  @InjectManager()
  @EmitEvents()
  async deleteFormMessages(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    return await this.deleteFormMessages_([...new Set(ids)], sharedContext)
  }

  @InjectTransactionManager()
  protected async deleteFormMessages_(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    const found = new Set(await lockFormMessages(ids, sharedContext))
    const gone = ids.find((id) => !found.has(id))
    if (gone !== undefined) {
      throw formMessageNotFound(gone)
    }
    await this.formMessages_.delete(ids, sharedContext)
    return ids
  }

  /**
   * Deletes the oldest messages for good that are past the option `forms`, at most
   * this many, and returns how many it deleted. Nothing without that option.
   */
  @InjectManager()
  @EmitEvents()
  async deleteOldFormMessages(
    limit: number,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<number> {
    return await this.deleteOldFormMessages_(limit, sharedContext)
  }

  @InjectTransactionManager()
  protected async deleteOldFormMessages_(
    limit: number,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<number> {
    const { keepDays } = this.options_.forms
    if (keepDays === null) {
      return 0
    }
    // Leaves out what someone else is deleting now, so nobody waits for anybody.
    const old = await read<{ id: string }>(
      `select id from storefront_studio_form_submission
       where deleted_at is null and created_at < now() - ? * interval '1 day'
       order by created_at, id limit ? for update skip locked`,
      [keepDays, limit],
      sharedContext
    )
    if (old.length > 0) {
      await this.formMessages_.delete(
        old.map(({ id }) => id),
        sharedContext
      )
    }
    return old.length
  }

  /** Adds an image whose file is stored. The file must have been checked. */
  @InjectManager()
  @EmitEvents()
  async addImage(
    input: NewImage,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImageDetails> {
    return toImageDetails(await this.addImage_(input, sharedContext), {
      used_in: [],
      earlier_versions: [],
    })
  }

  @InjectTransactionManager()
  protected async addImage_(
    input: NewImage,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImageRow> {
    return await this.images_.create({ ...input, alt: "" }, sharedContext)
  }

  /**
   * A page of the images that pass the filters, and the number of images on all
   * pages.
   */
  @InjectManager()
  async listImages(
    filters: ImageFilters,
    page: { order: ImageOrder; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ images: Image[]; count: number }> {
    return await this.listImages_(filters, page, inOneSnapshot(sharedContext))
  }

  @InjectTransactionManager()
  protected async listImages_(
    filters: ImageFilters,
    page: { order: ImageOrder; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ images: Image[]; count: number }> {
    const { conditions, values } = imageConditions(filters)
    const from = `from storefront_studio_image i
      where i.deleted_at is null
        ${conditions.map((condition) => `and ${condition}`).join(" ")}`
    const [{ count }] = await read<{ count: string }>(
      `select count(*) as count ${from}`,
      values,
      sharedContext
    )
    const rows = await read<ImageRow>(
      `select i.* ${from}
       order by ${imagesSortedBy[page.order]}, i.id desc limit ? offset ?`,
      [...values, page.limit, page.offset],
      sharedContext
    )
    const usageCounts = await countImageUse(
      rows.map(({ id }) => id),
      sharedContext
    )
    return {
      images: rows.map((row) => toImage(row, usageCounts.get(row.id) ?? 0)),
      count: Number(count),
    }
  }

  @InjectManager()
  async retrieveImage(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImageDetails> {
    return await this.retrieveImage_(id, inOneSnapshot(sharedContext))
  }

  @InjectTransactionManager()
  protected async retrieveImage_(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImageDetails> {
    const row = await findImage(id, "", sharedContext)
    if (!row) {
      throw imageNotFound(id)
    }
    return toImageDetails(row, await findImageUse(id, sharedContext))
  }

  /** The type's own fields of the last version that was published. */
  @InjectManager()
  async lastPublishedFields(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Record<string, unknown> | undefined> {
    const last = await lastVersion(id, sharedContext)
    const [version] = last
      ? await read<{ fields: Record<string, unknown> }>(
          `select content->'fields' as fields
           from storefront_studio_entry_version where id = ?`,
          [last.id],
          sharedContext
        )
      : []
    return version?.fields
  }

  /** The ones of these entries that exist, whether they are live or not. */
  @InjectManager()
  async findEntryTypes(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ id: string; type: string }[]> {
    return await read<{ id: string; type: string }>(
      `select id, type from storefront_studio_entry
       where id in (select jsonb_array_elements_text(?::jsonb))
         and deleted_at is null`,
      [JSON.stringify(ids)],
      sharedContext
    )
  }

  /**
   * Where visitors of these channels find the ones of these entries that they can
   * see in the language: at the entry's address there, or at the storefront's own
   * for the homepage, which is there in every language.
   */
  @InjectManager()
  async findReachableEntries(
    ids: string[],
    channelIds: string[],
    locale: string | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ReachableEntry[]> {
    const entries = await read<ReachableEntry & { is_enabled: boolean }>(
      `select e.id, e.type, e.title, coalesce(l.slug, e.slug) as slug,
              coalesce(l.is_enabled, true) as is_enabled
       from storefront_studio_entry e
       left join storefront_studio_entry_locale l
         on l.entry_id = e.id and l.locale = ? and l.deleted_at is null
       where e.id in (select jsonb_array_elements_text(?::jsonb))
         and e.published_at is not null
         and e.deleted_at is null and ${isInChannels(channelIds)}`,
      // No language has an empty code, so the original finds no row of one.
      [locale ?? "", JSON.stringify(ids), ...channelIds],
      sharedContext
    )
    if (entries.length === 0) {
      return []
    }
    const homepageId = await findHomepageId(channelIds, sharedContext)
    return entries.flatMap(({ is_enabled, ...entry }) => {
      const is_homepage = entry.id === homepageId
      return is_enabled || is_homepage
        ? [{ ...entry, is_homepage, locale: is_enabled ? locale : null }]
        : []
    })
  }

  /** What the admin's screens tell of the ones of these entries that exist. */
  @InjectManager()
  async findLinkedEntries(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LinkedEntry[]> {
    const entries = await read<
      Omit<LinkedEntry, "locales"> & { translations: unknown }
    >(
      `select e.id, e.type, e.published_at is not null as is_live,
              exists (
                select 1 from storefront_studio_placement p
                where p.entry_id = e.id and p.role = ?
                  and p.sales_channel_id is null and p.deleted_at is null
              ) as is_homepage,
              case when e.published_at is null then v.title else e.title end
                as title,
              case when e.published_at is null then v.slug
                else coalesce(e.slug, '') end as slug,
              case
                when e.published_at is null
                  then nullif(v.content->'sales_channel_ids', 'null')
                when e.all_channels then null
                else (
                  select coalesce(
                    jsonb_agg(c.sales_channel_id order by c.sales_channel_id),
                    '[]'
                  )
                  from storefront_studio_entry_channel c
                  where c.entry_id = e.id and c.deleted_at is null
                )
              end as sales_channel_ids,
              case when e.published_at is null
                then v.content->'translations' end as translations
       from storefront_studio_entry e
       join storefront_studio_entry_version v
         on v.entry_id = e.id and v.status = 'draft' and v.deleted_at is null
       where e.id in (select jsonb_array_elements_text(?::jsonb))
         and e.deleted_at is null`,
      [HOMEPAGE, JSON.stringify(ids)],
      sharedContext
    )
    const rows = await this.listStorefrontStudioEntryLocales(
      { entry_id: entries.flatMap(({ id, is_live }) => (is_live ? id : [])) },
      {},
      sharedContext
    )
    return entries.map(({ translations, ...entry }) => ({
      ...entry,
      locales: entry.is_live
        ? rows
            .filter(({ entry_id }) => entry_id === entry.id)
            .map(({ locale, is_enabled, slug }) => ({
              locale,
              is_enabled,
              slug: slug ?? "",
              title: "",
            }))
        : Object.entries(
            (translations ?? {}) as DraftContent["translations"]
          ).map(([locale, { is_enabled, slug, title }]) => ({
            locale,
            is_enabled,
            slug,
            title: title?.value ?? "",
          })),
    }))
  }

  /** The entries that are live at these addresses, in any channel and any language. */
  @InjectManager()
  async findEntriesAt(
    addresses: { type: string; slug: string }[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ type: string; slug: string; id: string }[]> {
    if (addresses.length === 0) {
      return []
    }
    return await read<{ type: string; slug: string; id: string }>(
      `select distinct a.type, a.slug, e.id
       from jsonb_to_recordset(?::jsonb) as a(type text, slug text)
       join storefront_studio_entry e
         on e.type = a.type and e.published_at is not null
           and e.deleted_at is null
           and (e.slug = a.slug or exists (
             select 1 from storefront_studio_entry_locale l
             where l.entry_id = e.id and l.slug = a.slug and l.is_enabled
               and l.deleted_at is null
           ))
       order by e.id`,
      [JSON.stringify(addresses)],
      sharedContext
    )
  }

  /** The ones of these images that exist. */
  @InjectManager()
  async findImageIds(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    return await existingImages(ids, "", sharedContext)
  }

  /** What a storefront gets of these images, for those that exist. */
  @InjectManager()
  async findStoreImages(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<(StoreImage & { id: string })[]> {
    return await read<StoreImage & { id: string }>(
      `select id, url, alt, width, height from storefront_studio_image
       where id in (select jsonb_array_elements_text(?::jsonb))
         and deleted_at is null`,
      [JSON.stringify(ids)],
      sharedContext
    )
  }

  /**
   * The entries that are live with an image, with the addresses where visitors
   * see it.
   */
  @InjectManager()
  async findLiveImageEntries(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LiveImageEntry[]> {
    const entries = await read<
      Pick<EntryRow, "id" | "type" | "record_id" | "slug"> & {
        locale_rows: LiveRow[]
      }
    >(
      `select e.id, e.type, e.record_id, e.slug, coalesce((
         select json_agg(json_build_object('locale', l.locale, 'slug', l.slug))
         from storefront_studio_entry_locale l
         where l.entry_id = e.id and l.deleted_at is null
       ), '[]') as locale_rows
       from ${imageUse}
       where u.image_id = ? and u.deleted_at is null and ${isLiveVersion}
       order by e.id`,
      [id],
      sharedContext
    )
    return entries.map(({ locale_rows, record_id, ...entry }) => ({
      ...entry,
      ...recordIdsOf({ ...entry, record_id }),
      locales: localeAddresses(
        toAddresses({ slug: entry.slug, rows: { [localeModel]: locale_rows } })
      ),
    }))
  }

  /**
   * Changes an image while nobody else can change or delete it. `change` gets it
   * as it is and gives the columns to write; when it fails, nothing is written.
   * `undefined` when there is no such image.
   */
  @InjectManager()
  @EmitEvents()
  async changeImage(
    id: string,
    change: (image: Required<ImageColumns>) => Promise<ImageColumns>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImageDetails | undefined> {
    const changed = await this.changeImage_(id, change, sharedContext)
    return changed && toImageDetails(changed.row, changed.use)
  }

  @InjectTransactionManager()
  protected async changeImage_(
    id: string,
    change: (image: Required<ImageColumns>) => Promise<ImageColumns>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ row: ImageRow; use: ImageUse } | undefined> {
    // Not `for update`, so that content that uses the image can still be saved.
    const row = await findImage(id, "for no key update", sharedContext)
    if (!row) {
      return undefined
    }
    // Not after the commit: a failure there could not be undone.
    const use = await findImageUse(id, sharedContext)
    const columns = await change({ name: row.name, alt: row.alt })
    return {
      row:
        Object.keys(columns).length > 0
          ? await this.images_.update({ id, ...columns }, sharedContext)
          : row,
      use,
    }
  }

  /**
   * Deletes an image for good, and returns the id of its file, which is still
   * there. One that is in use is refused. `removeTexts` runs before it, while
   * nobody else can change the image or start to use it, and removes its
   * translations from Medusa. It gets the file's id too. `undefined` when there
   * is no such image.
   */
  @InjectManager()
  @EmitEvents()
  async deleteImage(
    id: string,
    removeTexts: (fileId: string) => Promise<void>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | undefined> {
    return await this.deleteImage_(id, removeTexts, sharedContext)
  }

  @InjectTransactionManager()
  protected async deleteImage_(
    id: string,
    removeTexts: (fileId: string) => Promise<void>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | undefined> {
    const row = await findImage(id, "for update", sharedContext)
    if (!row) {
      return undefined
    }
    // After the lock, so this has what the last save left.
    const { used_in } = await findImageUse(id, sharedContext)
    if (used_in.length > 0) {
      throw new ImageInUseError(used_in)
    }
    await removeTexts(row.file_id)
    // Those of earlier versions.
    await this.imageUsage_.delete({ image_id: id }, sharedContext)
    await this.images_.delete(id, sharedContext)
    return row.file_id
  }

  /**
   * The entry, which nobody else can publish, unpublish, place or delete until
   * the transaction ends. Always taken before the locks on the draft, on slugs
   * and on placements.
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
   * Refuses an id that cannot be the id of the live row of the block, or of the
   * item of a list: one without the prefix of its table, or one that another entry
   * has. An id that is not in the stored draft may be one that an undo brings
   * back. One that is stored in the same place stays: the definition can be gone,
   * or have got another table or prefix since. In a restore, `restored` has what
   * counts as stored.
   */
  @InjectTransactionManager()
  protected async checkIds_(
    { id: entryId, type }: Pick<EntryRow, "id" | "type">,
    content: DraftContent,
    draft: ContentWithIds,
    restored: ContentWithIds | undefined,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const isStored = placesIn(restored ?? draft)
    refuseIds(
      type,
      content,
      (id, prefix, place) =>
        !(prefix && id.startsWith(`${prefix}_`)) && !isStored(id, place)
    )

    const known = pathsById(draft)
    const paths = pathsById(content)
    const added = [...paths.keys()].filter((id) => !known.has(id))
    if (added.length === 0) {
      return
    }
    // Two entries that add one id at once must not both find it free.
    await lockKeys(
      added.map((id) => `storefront_studio_block:${id}`),
      sharedContext
    )
    // Of the blocks, and of the items in their lists and in the entry's own. A
    // field that is not a list has nothing with an id in it.
    const taken = await read<{ id: string }>(
      `select distinct ids.id #>> '{}' as id
       from storefront_studio_entry_version v,
         lateral (
           select jsonb_path_query(v.content, '$.blocks[*].id') as id
           union all
           select jsonb_path_query(v.content, '$.blocks[*].fields.*[*].id')
           union all
           select jsonb_path_query(v.content, '$.fields.*[*].id')
         ) ids
       where v.entry_id <> ? and v.deleted_at is null
         and ids.id #>> '{}' = any(${textArray(added)})`,
      [entryId, ...added],
      sharedContext
    )
    if (taken.length > 0) {
      throw new InvalidContentError(
        taken.map(({ id }) => ({
          path: `${paths.get(id)}.id`,
          code: "duplicate_id",
          message: "Another entry has this id.",
        }))
      )
    }
  }
}

/** The same entry or block without the lists that its definition does not have. */
const withDefinedLists = <Owner extends Pick<StoredContent, "fields">>(
  owner: Owner,
  definition: Definition | undefined
): Owner =>
  withListsOf(owner, definition ? listsOf(definition).map(([name]) => name) : [])

/**
 * The content of a draft for another entry, in which blocks and items get ids of
 * their own. Blocks and lists without a definition are left out: they could not get
 * ids that fit a table.
 */
function copyOf(type: string, draft: Draft): DraftContent {
  const { title, slug, sales_channel_ids, translations, ...own } =
    withoutReplaces(draft)
  return {
    title,
    slug,
    sales_channel_ids,
    translations,
    fields: withoutPublishDay(
      type,
      withoutItemIds(withDefinedLists(own, contentTypes.get(type))).fields
    ),
    blocks: own.blocks.flatMap((block) => {
      const blockType = blockTypesOf(type).get(block.type)
      return blockType ? [withoutIds(withDefinedLists(block, blockType))] : []
    }),
  }
}

/** A copy has its own first publish. */
const withoutPublishDay = (
  type: string,
  fields: DraftContent["fields"]
): DraftContent["fields"] =>
  Object.fromEntries(
    Object.entries(fields).map(([name, value]) => {
      const field = contentTypes.get(type)?.fields[name]
      const isPublishDay = field?.kind === "date" && field.isPublishDay
      return [name, isPublishDay ? field.empty : value]
    })
  )

/**
 * The draft as a publish changes it, if it does: in the type's own fields, an empty
 * day is filled in and the entries that are gone are left out. `source` is what was
 * published, the draft itself or what was scheduled. A field that was changed in the
 * draft since then stays as it is, and what the draft still has of the schedule's
 * `replaces` goes, because the publish has used it up.
 */
function completedDraft(
  type: string,
  draft: StoredContent,
  source: StoredContent,
  published: DraftContent
): StoredContent | undefined {
  const names = Object.entries(contentTypes.get(type)?.fields ?? {}).flatMap(
    ([name, field]) =>
      field.kind !== "list" &&
      (field.kind === "entries" || field.isPublishDay) &&
      !isSame(source.fields[name] ?? field.empty, published.fields[name]) &&
      isSame(
        draft.fields[name] ?? field.empty,
        source.fields[name] ?? field.empty
      )
        ? [name]
        : []
  )
  const fields = Object.fromEntries(
    names.map((name) => [name, published.fields[name]])
  )
  // The draft's own `replaces` are left out where it is read, by its revision.
  const settled = source === draft ? draft : withoutUsedReplaces(draft, source)
  return names.length === 0 && (source === draft || isSame(settled, draft))
    ? undefined
    : { ...settled, fields: { ...settled.fields, ...fields } }
}

/** The path to each block and each item of a list that has an id. */
function pathsById(content: ContentWithIds): Map<string, string> {
  const paths = new Map<string, string>()
  const addItems = (
    owner: Pick<StoredContent, "fields">,
    ownerPath: string
  ) => {
    for (const { item, path } of itemsIn(owner, ownerPath)) {
      if (item.id !== undefined) {
        paths.set(item.id, path)
      }
    }
  }
  addItems(content, "")
  content.blocks.forEach((block, index) => {
    const blockPath = `blocks.${block.id ?? index}`
    if (block.id !== undefined) {
      paths.set(block.id, blockPath)
    }
    addItems(block, blockPath)
  })
  return paths
}

/** Where an id is: that of a block, or of an item in a list. */
type IdPlace = {
  /** The block, or the one with the list. Missing for a list of the entry's own. */
  block?: DraftBlock
  /** The name of the field that an item is in. */
  list?: string
}

/**
 * Tells whether this content has an id in the same place: that of a block of the
 * same type, or in the same list of the entry or of the same block.
 */
function placesIn(
  stored: ContentWithIds
): (id: string, place: IdPlace) => boolean {
  const blocksById = new Map(stored.blocks.map((block) => [block.id, block]))
  const isIn = (
    owner: Pick<StoredContent, "fields">,
    list: string,
    id: string
  ) =>
    listsIn(owner).some(
      ([name, items]) => name === list && items.some((item) => item.id === id)
    )
  return (id, { block, list }) => {
    if (!block) {
      return list !== undefined && isIn(stored, list, id)
    }
    const before = block.id === undefined ? undefined : blocksById.get(block.id)
    if (before?.type !== block.type) {
      return false
    }
    return list === undefined || isIn(before, list, id)
  }
}

/**
 * Asks for each block and each item of a list whether its id is refused, with the
 * prefix that it should have, if there is a table for it. As in the content check,
 * a refused id is not in the path: its position is.
 */
function refuseIds(
  type: string,
  content: DraftContent,
  isRefused: (
    id: string,
    prefix: string | undefined,
    place: IdPlace
  ) => boolean
): void {
  const errors: ContentError[] = []
  /** Returns the path of what has the id. */
  const check = (
    id: string | undefined,
    place: IdPlace,
    parentPath: string,
    index: number
  ): string => {
    const prefix = rowPrefixOf(
      place.block ? blockTypes.get(place.block.type) : contentTypes.get(type),
      place.list
    )
    if (id === undefined || !isRefused(id, prefix, place)) {
      return `${parentPath}.${id ?? index}`
    }
    const path = `${parentPath}.${index}`
    errors.push({
      path: `${path}.id`,
      code: "invalid_id",
      message: "This id cannot be used here. Leave it out to add something new.",
    })
    return path
  }
  const checkItems = (
    owner: Pick<StoredContent, "fields">,
    block: DraftBlock | undefined,
    fieldsPath: string
  ) => {
    for (const [list, items] of listsIn(owner)) {
      items.forEach((item, index) =>
        check(item.id, { block, list }, `${fieldsPath}.${list}`, index)
      )
    }
  }
  checkItems(content, undefined, "fields")
  content.blocks.forEach((block, index) => {
    const path = check(block.id, { block }, "blocks", index)
    checkItems(block, block, `${path}.fields`)
  })
  if (errors.length > 0) {
    throw new InvalidContentError(errors)
  }
}

/**
 * Gives each new block, and each new item of a list, an id with its table's
 * prefix, for its live row.
 */
function withIds(type: string, content: DraftContent): DraftContent {
  const withItemIds = <Owner extends Pick<StoredContent, "fields">>(
    owner: Owner,
    definition: Definition | undefined
  ): Owner =>
    mapItems(owner, (item, list) => ({
      ...item,
      id: item.id ?? newId(definition, list),
    }))
  return {
    ...withItemIds(content, contentTypes.get(type)),
    blocks: content.blocks.map((block) => {
      const definition = blockTypes.get(block.type)
      return {
        ...withItemIds(block, definition),
        id: block.id ?? newId(definition),
      }
    }),
  }
}

function newId(definition: Definition | undefined, list?: string): string {
  const prefix = rowPrefixOf(definition, list)
  if (!prefix) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The type "${definition?.type}"${list ? `, in "${list}",` : ""} has no table with an id prefix.`
    )
  }
  return generateEntityId(undefined, prefix)
}

/**
 * Of the table of a content type or a block, or of one of its lists. `undefined`
 * when there is no such type or list any more.
 */
function rowPrefixOf(
  definition: Definition | undefined,
  list?: string
): string | undefined {
  const model =
    list === undefined ? definition?.model : listNamed(definition, list)?.model
  return model === undefined ? undefined : idPrefixOf(model)
}

/**
 * For a transaction whose queries all see one moment. By default each sees what
 * is committed when it starts, so a publish in between would give a visitor the
 * old title with the new blocks.
 */
function inOneSnapshot(sharedContext: Context): Context {
  return { ...sharedContext, isolationLevel: "repeatable read" }
}

/** In SQL, a column of the last published version of `v`'s entry. */
const lastPublished = (column: "revision" | "refusal") => `(
  select p.${column} from storefront_studio_entry_version p
  where p.entry_id = v.entry_id and p.status = 'published'
    -- For the index on it, which has only these.
    and p.number is not null and p.deleted_at is null
  order by p.number desc limit 1
)`

/** The conditions in SQL for the entry `e` and its draft `v`, as in `toEntry`. */
const hasStatus: Record<EntryStatus, string> = {
  draft: "e.published_at is null",
  published: `(e.published_at is not null
    and v.revision = ${lastPublished("revision")})`,
  changed: `(e.published_at is not null
    and v.revision is distinct from ${lastPublished("revision")})`,
}

const hasSchedule = (condition: string) => `exists (
  select 1 from storefront_studio_entry_version s
  where s.entry_id = v.entry_id and s.status = 'scheduled'
    and s.deleted_at is null and ${condition}
)`

const isScheduleFailed = `(${hasSchedule("s.refusal is not null")}
  or (e.published_at is not null and ${lastPublished("refusal")} is not null))`

/** In SQL, whether the mark is the one that the entry `e` with its draft `v` has. */
const hasMark = (mark: EntryMark): string =>
  mark === "schedule_failed"
    ? isScheduleFailed
    : mark === "scheduled"
      ? `(${hasSchedule("true")} and not ${isScheduleFailed})`
      : `(${hasStatus[mark]} and not ${hasSchedule("true")} and not ${isScheduleFailed})`

/** In SQL: a post gets its date with its first publish, so that comes last of all. */
const dateOfDraft = `coalesce(nullif(v.content->'fields'->>'date', ''), '9999-12-31')`

const sortedBy: Record<EntryOrder, string> = {
  // Otherwise capitals can come first.
  title: "lower(v.title)",
  "-title": "lower(v.title) desc",
  created_at: "e.created_at",
  "-created_at": "e.created_at desc",
  updated_at: "v.updated_at",
  "-updated_at": "v.updated_at desc",
  date: `${dateOfDraft}, e.created_at`,
  "-date": `${dateOfDraft} desc, e.created_at desc`,
}

const comparisons: Record<keyof DateFilter, string> = {
  $gte: ">=",
  $gt: ">",
  $lte: "<=",
  $lt: "<",
}

/**
 * In SQL, the `TranslationState` of `v`'s entry over these languages, with a
 * place for each of them. The row without a language counts when at least one of
 * them has none of its own. With no language on, nothing is left to translate.
 * `null` for a draft without counts, of which nobody knows.
 */
function translationState(locales: string[]): string {
  return `(
    select case
      when not exists (
        select 1 from storefront_studio_entry_translation counted
        where counted.entry_id = v.entry_id and counted.locale is null
          and counted.deleted_at is null
      ) then null
      when coalesce(bool_and(t.missing = 0 and t.outdated = 0), true) then 'ready'
      when bool_and(t.total > 0 and t.missing = t.total) then 'not_started'
      else 'incomplete'
    end
    from (select ${textArray(locales)} as locales) store
    join storefront_studio_entry_translation t
      on t.entry_id = v.entry_id and t.is_enabled and t.deleted_at is null
        and (t.locale = any(store.locales) or (t.locale is null and (
          select count(*) from storefront_studio_entry_translation named
          where named.entry_id = v.entry_id and named.deleted_at is null
            and named.locale = any(store.locales)
        ) < cardinality(store.locales)))
  )`
}

/** In SQL, each entry `e` with its draft `v` that passes the conditions. */
function draftsWith(conditions: string[]): string {
  return `from storefront_studio_entry_version v
    join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
    where v.status = 'draft' and v.deleted_at is null
      ${conditions.map((condition) => `and ${condition}`).join(" ")}`
}

/** The filters in SQL, for the entry `e` and its draft `v`. */
function entryConditions(
  filters: EntryFilters,
  locales: string[]
): {
  conditions: string[]
  values: string[]
} {
  const conditions: string[] = []
  const values: string[] = []
  const add = (condition: string, ...itsValues: string[]) => {
    conditions.push(condition)
    values.push(...itsValues)
  }
  const {
    type,
    record_id,
    q,
    id,
    role,
    status,
    sales_channel_id,
    category_id,
    translations,
  } = filters
  if (type) {
    add("e.type = ?", type)
  }
  if (record_id) {
    add(`e.record_id = any(${textArray(record_id)})`, ...record_id)
  }
  if (q) {
    const pattern = containing(q)
    add("(v.title ilike ? or v.slug ilike ?)", pattern, pattern)
  }
  if (id) {
    add(`e.id = any(${textArray(id)})`, ...id)
  }
  if (role) {
    add(
      `exists (
        select 1 from storefront_studio_placement p
        where p.entry_id = e.id and p.deleted_at is null
          and p.role = any(${textArray(role)})
      )`,
      ...role
    )
  }
  if (status) {
    add(`(${status.map(hasMark).join(" or ") || "false"})`)
  }
  if (sales_channel_id) {
    // A draft from before there were channels has no key for them, which means
    // all channels, as `null` does.
    add(
      `(coalesce(v.content->'sales_channel_ids', 'null') = 'null'
        or v.content->'sales_channel_ids' @> any(
          select to_jsonb(channel) from unnest(${textArray(sales_channel_id)}) channel
        ))`,
      ...sales_channel_id
    )
  }
  if (category_id) {
    add(
      `(e.type = ? and v.content->'fields'->'categories' @> any(
        select to_jsonb(category) from unnest(${textArray(category_id)}) category
      ))`,
      POST,
      ...category_id
    )
  }
  if (translations) {
    add(
      `${translationState(locales)} = any(${textArray(translations)})`,
      ...locales,
      ...translations
    )
  }
  addDates("e.created_at", filters.created_at, add)
  addDates("v.updated_at", filters.updated_at, add)
  return { conditions, values }
}

const imagesSortedBy: Record<ImageOrder, string> = {
  name: "lower(i.name)",
  "-name": "lower(i.name) desc",
  created_at: "i.created_at",
  "-created_at": "i.created_at desc",
}

/** In SQL, each use `u` of an image by a version `v` of the entry `e`. */
const imageUse = `storefront_studio_image_usage u
  join storefront_studio_entry_version v
    on v.id = u.version_id and v.deleted_at is null
  join storefront_studio_entry e on e.id = u.entry_id and e.deleted_at is null`

/** The condition in SQL that the version `v` of the entry `e` is what is live. */
const isLiveVersion = `(
  v.status = 'published' and e.published_at is not null and not exists (
    select 1 from storefront_studio_entry_version newer
    where newer.entry_id = v.entry_id and newer.status = 'published'
      and newer.number > v.number and newer.deleted_at is null
  )
)`

/**
 * The same that it keeps its images from being deleted: the draft does too, and what
 * is to go live.
 */
const needsItsImages = `(v.status in ('draft', 'scheduled') or ${isLiveVersion})`

/** The filters in SQL, for the image `i`. */
function imageConditions({ q, type, created_at, is_used }: ImageFilters): {
  conditions: string[]
  values: string[]
} {
  const conditions: string[] = []
  const values: string[] = []
  const add = (condition: string, ...itsValues: string[]) => {
    conditions.push(condition)
    values.push(...itsValues)
  }
  if (q) {
    // As names are stored.
    add("i.name ilike ?", containing(q.normalize("NFC")))
  }
  if (type) {
    add(`i.type = any(${textArray(type)})`, ...type)
  }
  if (is_used !== undefined) {
    add(
      `${is_used ? "" : "not "}exists (
        select 1 from ${imageUse}
        where u.image_id = i.id and u.deleted_at is null and ${needsItsImages}
      )`
    )
  }
  addDates("i.created_at", created_at, add)
  return { conditions, values }
}

/**
 * The ids of those messages that are there. With a lock, so that of two deletes at once
 * only one finds a message, and in one order, so that they do not block each other.
 */
async function lockFormMessages(
  ids: string[],
  sharedContext: Context
): Promise<string[]> {
  // PostgreSQL would fail on the others, and no message can have them.
  const possible = ids.filter(isStorableText)
  const rows = await read<{ id: string }>(
    `select id from storefront_studio_form_submission
     where id = any(${textArray(possible)}) and deleted_at is null
     order by id for update`,
    possible,
    sharedContext
  )
  return rows.map(({ id }) => id)
}

/** Rows in SQL, from `from` on, with the values for its `?`. */
type Selection = { from: string; values: string[] }

/** Those of a table that are there and pass every condition. */
const selection = (
  table: string,
  conditions: string[],
  values: string[]
): Selection => {
  const [, alias] = table.split(" ")
  const passes = [`${alias}.deleted_at is null`, ...conditions]
  return { from: `from ${table} where ${passes.join(" and ")}`, values }
}

const formMessagesSortedBy: Record<FormMessageOrder, string> = {
  name: "lower(m.name), m.id desc",
  "-name": "lower(m.name) desc, m.id desc",
  created_at: "m.created_at, m.id desc",
  "-created_at": "m.created_at desc, m.id desc",
}

/** The messages that pass the filters, each as `m`. */
function formMessagesPassing({
  q,
  entry_id,
  sales_channel_id,
  created_at,
}: FormMessageFilters): Selection {
  const conditions: string[] = []
  const values: string[] = []
  const add = (condition: string, ...itsValues: string[]) => {
    conditions.push(condition)
    values.push(...itsValues)
  }
  if (q) {
    // As the texts are stored.
    const pattern = containing(q.normalize("NFC"))
    const columns = ["name", "email", "message", "entry_title"]
    add(
      `(${columns.map((column) => `m.${column} ilike ?`).join(" or ")})`,
      ...columns.map(() => pattern)
    )
  }
  if (entry_id) {
    add(`m.entry_id = any(${textArray(entry_id)})`, ...entry_id)
  }
  if (sales_channel_id) {
    add(
      `m.sales_channel_id = any(${textArray(sales_channel_id)})`,
      ...sales_channel_id
    )
  }
  addDates("m.created_at", created_at, add)
  return selection("storefront_studio_form_submission m", conditions, values)
}

const redirectsSortedBy: Record<RedirectOrder, string> = {
  path: "r.path, r.query, r.id",
  "-path": "r.path desc, r.query desc, r.id",
  created_at: "r.created_at, r.id",
  "-created_at": "r.created_at desc, r.id",
}

/** The redirects that pass the filters, each as `r`. */
function redirectsPassing({
  q,
  sales_channel_id,
  reference,
}: RedirectFilters): Selection {
  const conditions: string[] = []
  const values: string[] = []
  if (q) {
    // As the addresses are stored.
    const pattern = containing(q.normalize("NFC"))
    conditions.push(
      // 63 is "?", which would be taken for the place of a value.
      `(r.path || case r.query when '' then '' else chr(63) || r.query end ilike ?
        or r.url ilike ?)`
    )
    values.push(pattern, pattern)
  }
  if (sales_channel_id) {
    conditions.push(`r.sales_channel_id = any(${textArray(sales_channel_id)})`)
    values.push(...sales_channel_id)
  }
  if (reference) {
    conditions.push(
      `coalesce(r.reference, '${TYPED_ADDRESS}') = any(${textArray(reference)})`
    )
    values.push(...reference)
  }
  return selection("storefront_studio_redirect r", conditions, values)
}

/** A pattern in SQL that finds the text anywhere. */
function containing(text: string): string {
  return `%${text.replace(/[\\%_]/g, "\\$&")}%`
}

function addDates(
  column: string,
  filter: DateFilter | undefined,
  add: (condition: string, value: string) => void
): void {
  for (const [operator, comparison] of Object.entries(comparisons)) {
    const date = filter?.[operator as keyof DateFilter]
    if (date) {
      add(`${column} ${comparison} ?::timestamptz`, date.toISOString())
    }
  }
}

/** What each entry has of its last published version and its scheduled one. */
async function historiesOf(
  entryIds: string[],
  sharedContext: Context
): Promise<Map<string, EntryHistory>> {
  if (entryIds.length === 0) {
    return new Map()
  }
  const rows = await read<
    { entry_id: string; status: "published" | "scheduled" } & Parameters<
      typeof toSchedule
    >[0]
  >(
    `select distinct on (entry_id, status) entry_id, status, id, revision,
       starts_at, ends_at, refusal, created_at, created_by
     from storefront_studio_entry_version
     where status in ('published', 'scheduled') and deleted_at is null
       and entry_id in (${entryIds.map(() => "?").join(", ")})
     order by entry_id, status, number desc`,
    entryIds,
    sharedContext
  )
  const histories = new Map<string, EntryHistory>()
  for (const { entry_id, status, ...version } of rows) {
    histories.set(entry_id, {
      ...histories.get(entry_id),
      ...(status === "scheduled"
        ? { scheduled: toSchedule(version) }
        : {
            revision: version.revision,
            ends_at: toTimeText(version.ends_at),
            end_refusal: version.refusal,
          }),
    })
  }
  return histories
}

async function historyOf(
  entryId: string,
  sharedContext: Context
): Promise<EntryHistory> {
  return (await historiesOf([entryId], sharedContext)).get(entryId) ?? {}
}

async function scheduleOf(
  entryId: string,
  sharedContext: Context
): Promise<Schedule | null> {
  return (await historyOf(entryId, sharedContext)).scheduled ?? null
}

/** Each entry's status in these languages, in their order. */
async function translationStatuses(
  entryIds: string[],
  locales: string[],
  sharedContext: Context
): Promise<Map<string, TranslationStatus[]>> {
  if (locales.length === 0) {
    return new Map()
  }
  const rows = await read<{ entry_id: string } & LanguageCounts>(
    `select entry_id, locale, is_enabled, total, missing, outdated
     from storefront_studio_entry_translation
     where entry_id = any(${textArray(entryIds)}) and deleted_at is null
       and (locale is null or locale = any(${textArray(locales)}))`,
    [...entryIds, ...locales],
    sharedContext
  )
  const byEntry = new Map(
    entryIds.map((id) => [id, new Map<string | null, LanguageCounts>()])
  )
  for (const { entry_id, ...counts } of rows) {
    byEntry.get(entry_id)?.set(counts.locale, counts)
  }
  return new Map(
    [...byEntry].map(([id, counts]) => [
      id,
      locales.flatMap((locale) => {
        const found = counts.get(locale) ?? counts.get(null)
        return found ? [{ ...found, locale }] : []
      }),
    ])
  )
}

/** Whether Medusa was given the texts of this revision of the draft. */
async function hasWrittenTexts(
  { texts_version_id }: EntryRow,
  { revision }: Pick<VersionRow, "revision">,
  sharedContext: Context
): Promise<boolean> {
  // Missing, not `null`, on a row that was created in the same transaction.
  if (!texts_version_id) {
    return false
  }
  const versions = await read<{ revision: number }>(
    `select revision from storefront_studio_entry_version
     where id = ? and deleted_at is null`,
    [texts_version_id],
    sharedContext
  )
  return versions.some((version) => version.revision === revision)
}

/** `condition` is SQL. The default comes first. */
async function findPlacements(
  condition: string,
  values: string[],
  sharedContext: Context
): Promise<Placement[]> {
  // PostgreSQL would fail on them, and no placement can have them.
  if (!values.every(isStorableText)) {
    return []
  }
  return await read<Placement>(
    `select id, role, sales_channel_id, entry_id
     from storefront_studio_placement
     where ${condition} and deleted_at is null
     order by role, sales_channel_id nulls first`,
    values,
    sharedContext
  )
}

/** Each entry's placements, as an entry has them. */
async function placementsByEntry(
  entryIds: string[],
  sharedContext: Context
): Promise<Map<string, PlacementSummary[]>> {
  const found = await findPlacements(
    `entry_id = any(${textArray(entryIds)})`,
    entryIds,
    sharedContext
  )
  const result = new Map<string, PlacementSummary[]>()
  for (const { entry_id, ...placement } of found) {
    result.set(entry_id, [...(result.get(entry_id) ?? []), placement])
  }
  return result
}

async function placementsOf(
  entryId: string,
  sharedContext: Context
): Promise<PlacementSummary[]> {
  const placements = await placementsByEntry([entryId], sharedContext)
  return placements.get(entryId) ?? []
}

/** The channel whose own placements count. None for several, which get the default. */
const singleChannel = (channelIds: string[]): string[] =>
  channelIds.length === 1 ? channelIds : []

/**
 * The id of the homepage that an answer for these channels has: the own one of a
 * single channel, or else the default. It can be offline: see `undoLiveChange`.
 */
async function findHomepageId(
  channelIds: string[],
  sharedContext: Context
): Promise<string | undefined> {
  const single = singleChannel(channelIds)
  const placements = await findPlacements(
    `role = ? and (sales_channel_id is null
       or sales_channel_id = any(${textArray(single)}))`,
    [HOMEPAGE, ...single],
    sharedContext
  )
  // The default comes first.
  return placements.at(-1)?.entry_id
}

/** Refuses a time to go offline for a locked entry that cannot go offline. */
async function refuseEnd(
  { id, type }: EntryRow,
  sharedContext: Context
): Promise<void> {
  refuseOffline(type)
  await refusePlaced(id, sharedContext)
}

/** Site settings and menus are always live once they were published. */
function refuseOffline(type: string): void {
  if (contentTypes.get(type)?.role !== undefined) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Content of this type cannot be taken offline."
    )
  }
}

/** Refuses to take a locked entry offline while it has placements. */
async function refusePlaced(
  entryId: string,
  sharedContext: Context
): Promise<void> {
  const placements = await placementsOf(entryId, sharedContext)
  if (placements.length > 0) {
    throw new EntryInUseError(placements)
  }
}

/** Refuses a locked entry that was saved, scheduled or published since it was created. */
async function refuseChanged(
  entryId: string,
  sharedContext: Context
): Promise<void> {
  const changed = await read(
    `select 1 from storefront_studio_entry_version
     where entry_id = ? and deleted_at is null
       and (status <> 'draft' or revision > 1) limit 1`,
    [entryId],
    sharedContext
  )
  if (changed.length > 0) {
    throw new EntryChangedError()
  }
}

/** Why a locked entry, as it is live, cannot be used there, if it cannot. */
async function placementProblem(
  entry: EntryRow,
  slot: PlacementSlot,
  sharedContext: Context
): Promise<string | undefined> {
  const type = placementRoles.get(slot.role)
  if (entry.type !== type) {
    return `Only an entry of the type "${type}" can have the role "${slot.role}".`
  }
  if (entry.published_at === null) {
    return "The entry is not live. Publish it first."
  }
  const channels = entry.all_channels
    ? null
    : await read<{ sales_channel_id: string }>(
        `select sales_channel_id from storefront_studio_entry_channel
         where entry_id = ? and deleted_at is null`,
        [entry.id],
        sharedContext
      )
  const channelIds =
    channels && channels.map(({ sales_channel_id }) => sales_channel_id)
  if (isCovered(slot, channelIds)) {
    const history = await historyOf(entry.id, sharedContext)
    return history.ends_at || history.scheduled?.ends_at
      ? "The entry has a time at which it goes offline. Take that away first."
      : undefined
  }
  return slot.sales_channel_id === null
    ? "Only an entry that is live in all sales channels can be the default."
    : `The entry is not live in the sales channel "${slot.sales_channel_id}".`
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

/** The id of the entry that `findLiveEntry` finds. */
async function findLiveAddress(
  type: string,
  slug: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<string | undefined> {
  const found =
    locale === null
      ? await read<{ id: string }>(
          `select e.id from storefront_studio_entry e
           where e.type = ? and e.slug = ? and e.deleted_at is null
             and ${isInChannels(channelIds)}
           limit 2`,
          [type, slug, ...channelIds],
          sharedContext
        )
      : await read<{ id: string }>(
          `select e.id from storefront_studio_entry e
           where e.id in (
               -- Its own address in the language.
               select l.entry_id from storefront_studio_entry_locale l
               where l.slug = ? and l.locale = ? and l.is_enabled
                 and l.deleted_at is null
               union all
               -- The original's, unless it has its own there or is off.
               select o.id from storefront_studio_entry o
               where o.type = ? and o.slug = ? and o.deleted_at is null
                 and not exists (
                   select 1 from storefront_studio_entry_locale l
                   where l.entry_id = o.id and l.locale = ?
                     and (l.slug is not null or not l.is_enabled)
                     and l.deleted_at is null
                 )
             )
             and e.type = ? and e.deleted_at is null
             and ${isInChannels(channelIds)}
           limit 2`,
          [slug, locale, type, slug, locale, type, ...channelIds],
          sharedContext
        )
  if (found.length > 1) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Several sales channels of the publishable key have content at this address. Name one of them in `sales_channel_id`.",
      SALES_CHANNEL_REQUIRED
    )
  }
  return found[0]?.id
}

async function readOldAddresses(
  entryId: string,
  sharedContext: Context
): Promise<OldAddressRow[]> {
  return await read<OldAddressRow>(
    `select id, locale, slug, stopped_at from storefront_studio_old_address
     where entry_id = ? and deleted_at is null`,
    [entryId],
    sharedContext
  )
}

async function findRecordEntry(
  type: string,
  recordId: string,
  sharedContext: Context
): Promise<string | undefined> {
  const [entry] = await read<{ id: string }>(
    `select id from storefront_studio_entry
     where type = ? and record_id = ? and deleted_at is null`,
    [type, recordId],
    sharedContext
  )
  return entry?.id
}

/** The images that content names, also those that do not exist. */
function imageIdsIn(type: string, content: StoredContent): string[] {
  return [...new Set(imageReferences(type, content).map(({ id }) => id))]
}

/** The same for an entry's content. None when there is no such entry. */
async function imageIdsOf(
  entryId: string,
  content: StoredContent,
  sharedContext: Context
): Promise<string[]> {
  if (!isStorableText(entryId)) {
    return []
  }
  const [entry] = await read<{ type: string }>(
    `select type from storefront_studio_entry
     where id = ? and deleted_at is null`,
    [entryId],
    sharedContext
  )
  return entry ? imageIdsIn(entry.type, content) : []
}

/** The ones of these images that exist. `lock` is SQL. */
async function existingImages(
  ids: string[],
  lock: "" | "for key share",
  sharedContext: Context
): Promise<string[]> {
  if (ids.length === 0) {
    return []
  }
  const rows = await read<{ id: string }>(
    `select id from storefront_studio_image
     where id in (select jsonb_array_elements_text(?::jsonb))
       and deleted_at is null
     order by id ${lock}`,
    // One value, because a draft can name more than a query takes values.
    [JSON.stringify(ids)],
    sharedContext
  )
  return rows.map(({ id }) => id)
}

/**
 * Before a version that names these images is written: returns the ones that
 * exist, which nobody can delete until the transaction ends. Others can still use
 * them, and change their name and alt text. They are locked in sorted order and
 * before anything else, because whoever deletes one can take a while, and the
 * entry and its draft stay free then.
 */
async function lockImages(
  ids: string[],
  sharedContext: Context
): Promise<string[]> {
  return await existingImages(ids, "for key share", sharedContext)
}

/** Locks the images of an entry's draft and of all its versions in the same way. */
async function lockImagesOf(
  entryId: string,
  sharedContext: Context
): Promise<void> {
  await read(
    `select id from storefront_studio_image
     where id in (
         select image_id from storefront_studio_image_usage
         where entry_id = ? and deleted_at is null
       ) and deleted_at is null
     order by id for key share`,
    [entryId],
    sharedContext
  )
}

/** The entries that name an image, by title. */
async function findImageUse(
  id: string,
  sharedContext: Context
): Promise<ImageUse> {
  const rows = await read<
    Omit<ImageEntry, keyof RecordIds> &
      Pick<EntryRow, "record_id"> & { is_used: boolean; count: number }
  >(
    `select e.id, e.type, e.record_id, draft.title, coalesce((
         select json_agg(
           json_build_object(
             'id', p.id, 'role', p.role, 'sales_channel_id', p.sales_channel_id
           ) order by p.role, p.sales_channel_id nulls first
         )
         from storefront_studio_placement p
         where p.entry_id = e.id and p.deleted_at is null
       ), '[]') as placements,
       bool_or(${needsItsImages}) as is_used, count(*)::int as count
     from ${imageUse}
     join storefront_studio_entry_version draft
       on draft.entry_id = e.id and draft.status = 'draft'
         and draft.deleted_at is null
     where u.image_id = ? and u.deleted_at is null
     group by e.id, e.type, e.record_id, draft.title
     order by lower(draft.title), e.id`,
    [id],
    sharedContext
  )
  const entries = rows.map(({ record_id, ...entry }) => ({
    ...entry,
    ...recordIdsOf({ ...entry, record_id }),
  }))
  return {
    used_in: entries.flatMap(({ is_used, count: _count, ...entry }) =>
      is_used ? [entry] : []
    ),
    earlier_versions: entries.flatMap(({ is_used, ...entry }) =>
      is_used ? [] : [entry]
    ),
  }
}

/** The number of entries that use each image, for those that have some. */
async function countImageUse(
  ids: string[],
  sharedContext: Context
): Promise<Map<string, number>> {
  const rows = await read<{ image_id: string; count: number }>(
    `select u.image_id, count(distinct u.entry_id)::int as count
     from ${imageUse}
     where u.image_id = any(${textArray(ids)}) and u.deleted_at is null
       and ${needsItsImages}
     group by u.image_id`,
    ids,
    sharedContext
  )
  return new Map(rows.map(({ image_id, count }) => [image_id, count]))
}

/** `lock` is SQL, for a transaction that changes or deletes the image. */
async function findImage(
  id: string,
  lock: "" | "for no key update" | "for update",
  sharedContext: Context
): Promise<ImageRow | undefined> {
  // PostgreSQL would fail on it, and no image can have it.
  if (!isStorableText(id)) {
    return undefined
  }
  const [row] = await read<ImageRow>(
    `select * from storefront_studio_image
     where id = ? and deleted_at is null ${lock}`,
    [id],
    sharedContext
  )
  return row
}

/** How many drafts of posts are in each of these entries, without those with none. */
async function countPosts(
  ids: string[],
  sharedContext: Context
): Promise<Map<string, number>> {
  if (ids.length === 0) {
    return new Map()
  }
  const counts = await read<{ id: string; count: string }>(
    `select category.id, count(*) as count
     from storefront_studio_entry_version v
     join storefront_studio_entry e
       on e.id = v.entry_id and e.type = ? and e.deleted_at is null
     cross join lateral
       jsonb_array_elements_text(v.content->'fields'->'categories') category(id)
     where v.status = 'draft' and v.deleted_at is null
       and category.id = any(${textArray(ids)})
     group by category.id`,
    [POST, ...ids],
    sharedContext
  )
  return new Map(counts.map(({ id, count }) => [id, Number(count)]))
}

/** The id of the image that the list of a type shows of a draft, if it has one. */
function listedImageOf(
  type: string,
  fields: DraftContent["fields"] | null
): string | undefined {
  const definition = contentTypes.get(type)
  const name = definition?.listed?.find(
    (listed) => definition.fields[listed]?.kind === "image"
  )
  const value = name === undefined ? undefined : fields?.[name]
  return typeof value === "string" && value !== "" ? value : undefined
}

/** Without those that do not exist any more. */
async function urlsOfImages(
  ids: string[],
  sharedContext: Context
): Promise<Map<string, string>> {
  if (ids.length === 0) {
    return new Map()
  }
  const images = await read<{ id: string; url: string }>(
    `select id, url from storefront_studio_image
     where id = any(${textArray(ids)}) and deleted_at is null`,
    ids,
    sharedContext
  )
  return new Map(images.map(({ id, url }) => [id, url]))
}

type LastVersion = { id: string; number: number } & Pick<
  PreviousEnd,
  "ends_at" | "refusal"
>

/** Whether the time has come at which a locked entry goes offline. */
const hasEnded = (
  { published_at }: EntryRow,
  last: LastVersion | undefined
): boolean =>
  published_at !== null &&
  !!last?.ends_at &&
  new Date(last.ends_at) <= new Date()

/** The newest version in an entry's history. */
async function lastVersion(
  entryId: string,
  sharedContext: Context
): Promise<LastVersion | undefined> {
  const [version] = await read<LastVersion>(
    `select id, number, ends_at, refusal from storefront_studio_entry_version
     where entry_id = ? and status = 'published' and deleted_at is null
     order by number desc limit 1`,
    [entryId],
    sharedContext
  )
  return version
}

/**
 * The languages in which another live entry of the type has this one's address
 * in one of the channels, `null` for the original. In a language, an entry has
 * its own address there, or else the original's; whether the language is on, or
 * the store still has it, makes no difference. An entry in all channels shares
 * every channel, so it counts also for a draft that has none yet. Each language
 * comes with one of the entries that have the address there.
 */
async function takenLanguages(
  { id, type, slug, translations, sales_channel_ids }: EntryAddresses,
  sharedContext: Context
): Promise<
  { locale: string | null; used_by: NonNullable<ContentError["used_by"]> }[]
> {
  const own = Object.entries(translations).flatMap(([locale, translation]) =>
    translation.slug === "" ? [] : [{ locale, slug: translation.slug }]
  )
  // Nobody takes an empty one. An entry that describes a record has only that.
  const original = slug ?? ""
  if (original === "" && own.length === 0) {
    return []
  }
  const locales = own.map(({ locale }) => locale)
  const slugs = own.map((address) => address.slug)
  const rows = await read<{
    locale: string | null
    id: string
    title: string
    channel_ids: string[] | null
  }>(
    `with own as (
       select * from unnest(${textArray(locales)}, ${textArray(slugs)})
         as addresses(locale, slug)
     ), found as (
       -- The same original.
       select null::text as locale, o.id as entry_id
         from storefront_studio_entry o
         where o.type = ? and o.slug = ? and o.deleted_at is null
       union all
       -- This one's own is the other's original, in a language without its own.
       select own.locale, o.id from own
         join storefront_studio_entry o
           on o.type = ? and o.slug = own.slug and o.deleted_at is null
         where not exists (
           select 1 from storefront_studio_entry_locale l
           where l.entry_id = o.id and l.locale = own.locale
             and l.slug is not null and l.deleted_at is null
         )
       union all
       -- Both have it as their own.
       select l.locale, l.entry_id from own
         join storefront_studio_entry_locale l
           on l.slug = own.slug and l.locale = own.locale
             and l.deleted_at is null
       union all
       -- This one's original is the other's own.
       select l.locale, l.entry_id from storefront_studio_entry_locale l
         where l.slug = ? and l.deleted_at is null
           and l.locale not in (select own.locale from own)
     )
     select distinct on (found.locale) found.locale, e.id, e.title,
       case when e.all_channels then null else array(
         select c.sales_channel_id from storefront_studio_entry_channel c
         where c.entry_id = e.id and c.deleted_at is null
         order by c.sales_channel_id
       ) end as channel_ids
     from found
     join storefront_studio_entry e on e.id = found.entry_id
     where e.type = ? and e.id <> ? and e.deleted_at is null
       ${sales_channel_ids ? `and ${isInChannels(sales_channel_ids)}` : ""}
     order by found.locale nulls first, e.published_at, e.id`,
    [
      ...locales,
      ...slugs,
      type,
      original,
      type,
      original,
      type,
      id,
      ...(sales_channel_ids ?? []),
    ],
    sharedContext
  )
  return rows.map(({ locale, id, title, channel_ids }) => ({
    locale,
    used_by: {
      id,
      title,
      sales_channel_ids:
        sales_channel_ids && channel_ids
          ? channel_ids.filter((id) => sales_channel_ids.includes(id))
          : (channel_ids ?? sales_channel_ids),
    },
  }))
}

/**
 * Makes others wait who are about to take or free one of these addresses, in
 * any language: one entry's own can be another one's original.
 */
async function lockAddresses(
  type: string,
  addresses: Addresses[],
  sharedContext: Context
): Promise<void> {
  const slugs = addresses.flatMap(({ slug, translations }) => [
    slug,
    ...Object.values(translations).map((translation) => translation.slug),
  ])
  await lockKeys(
    slugs.flatMap((slug) =>
      slug ? [`storefront_studio_slug:${type}:${slug}`] : []
    ),
    sharedContext
  )
}

const redirectColumns =
  "id, path, query, reference, reference_id, url, sales_channel_id, created_at, updated_at"

/**
 * Makes others wait who are about to change any redirect, and returns all there are:
 * two that are saved at the same time could make a circle together.
 */
async function lockRedirects(
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  await lockKeys(["storefront_studio_redirects"], sharedContext)
  return await readRedirects(sharedContext)
}

async function readRedirects(
  sharedContext: Context
): Promise<PreviousRedirect[]> {
  return await read<PreviousRedirect>(
    `select ${redirectColumns} from storefront_studio_redirect
     where deleted_at is null`,
    [],
    sharedContext
  )
}

/** One message waits for the other, or many at once would all be let in. */
async function refuseTooManyMessages(
  blockId: string,
  maxPerHour: number,
  sharedContext: Context
): Promise<void> {
  if (maxPerHour === 0) {
    return
  }
  await lockKeys([`storefront_studio_form:${blockId}`], sharedContext)
  const [{ count }] = await read<{ count: string }>(
    `select count(*) as count from storefront_studio_form_submission
     where block_id = ? and deleted_at is null
       and created_at > now() - interval '1 hour'`,
    [blockId],
    sharedContext
  )
  if (Number(count) >= maxPerHour) {
    throw new TooManyMessagesError()
  }
}

/** Makes others wait who are about to change one of these placements. */
async function lockSlots(
  slots: PlacementSlot[],
  sharedContext: Context
): Promise<void> {
  await lockKeys(slots.map(slotKey), sharedContext)
}

const slotKey = ({ role, sales_channel_id }: PlacementSlot): string =>
  `storefront_studio_placement:${role}:${sales_channel_id ?? ""}`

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

/**
 * The rows without those of a join table that name an entry that is gone, which an
 * undo can have, or a publish when it is deleted meanwhile. The others cannot be
 * deleted until the transaction ends. Before any of the rows is written, or a delete
 * of one of them and this would wait for each other.
 */
async function withoutGone(
  rows: LiveRows,
  sharedContext: Context
): Promise<LiveRows> {
  const result = { ...rows }
  for (const type of contentTypes.values()) {
    for (const [, { model, column, entryType }] of joinsOf(type)) {
      const ids = (rows[model] ?? []).map((row) => String(row[column]))
      if (ids.length === 0) {
        continue
      }
      const found = await read<{ id: string }>(
        `select id from storefront_studio_entry
         where id in (${ids.map(() => "?").join(", ")}) and type = ?
           and deleted_at is null
         order by id for key share`,
        [...ids, entryType],
        sharedContext
      )
      const known = new Set<unknown>(found.map(({ id }) => id))
      result[model] = rows[model].filter((row) => known.has(row[column]))
    }
  }
  return result
}

/**
 * The ids of the entries that content names, which a publish has to lock. Without its
 * type, which is not known yet, so it can have too many.
 */
const namedEntryIds = ({ fields }: DraftContent): string[] =>
  [...contentTypes.values()].flatMap((type) =>
    joinsOf(type).flatMap(([name]) => {
      const ids = fields[name]
      return Array.isArray(ids) ? ids.map(String) : []
    })
  )

/** A workflow turns the dates of what it undoes into texts. */
function toRowData({ created_at, ...row }: LiveRow): LiveRow {
  return created_at === undefined
    ? row
    : { ...row, created_at: new Date(created_at as string | Date) }
}

function timeOf(date: Date | string | null | undefined): number | undefined {
  return date ? new Date(date).getTime() : undefined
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