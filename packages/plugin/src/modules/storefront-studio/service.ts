import type { Context, Logger } from "@medusajs/framework/types"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  EmitEvents,
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaService,
} from "@medusajs/framework/utils"
import type {
  ContentError,
  DraftContent,
  RecordIds,
  StoreImage,
} from "../../definitions"
import {
  storeBlocksNow,
  storeTypesNow,
  type StoreBlock,
} from "../../definitions/registry"
import {
  registerStoreDefinitions,
  reportClashes,
} from "../../definitions/store-definitions"
import * as data from "./data"
import type {
  ChangeTexts,
  CreateEntryInput,
  Dependencies,
  EntryAddresses,
  Internals,
  LiveChange,
  PreviousDraft,
  PublishEntryInput,
  SaveDraftInput,
} from "./data"
import { makeInternals } from "./data/internals"
import type {
  Draft,
  EntryFilters,
  EntryOrder,
  EntryMark,
  EntryWith,
  ListedEntry,
  PreviewVersion,
  RecordEntry,
  Version,
  VersionSummary,
} from "./entries"
import { addExtraLocales } from "./extra-locales"
import type {
  FormMessage,
  FormMessageFilters,
  FormMessageOrder,
  NewFormMessage,
} from "./form-messages"
import type {
  Image,
  ImageColumns,
  ImageDetails,
  ImageFilters,
  ImageOrder,
  LiveImageEntry,
  NewImage,
} from "./images"
import type {
  LiveEntry,
  LocaleAddress,
  PreviousLive,
  LinkedEntry,
  ReachableEntry,
} from "./live"
import * as models from "./models"
import type { OldAddress } from "./old-addresses"
import {
  parseOptions,
  type FormNotifications,
  type MenuPlace,
  type Paths,
  type PluginOptions,
  type Storefront,
} from "./options"
import type { Placement, PlacementSlot, PreviousPlacement } from "./placements"
import { installedVersion, isNewer, UpdateCheck } from "./plugin-version"
import type {
  Address,
  NewRedirect,
  Redirect,
  RedirectChange,
  RedirectFilters,
  RedirectOrder,
  PreviousRedirect,
  StoredRedirect,
} from "./redirects"
import type {
  ImportedRedirect,
  ImportSummary,
  LeftOut,
} from "./redirect-import"
import type {
  Due,
  PreviousEnd,
  PreviousSchedule,
  Refusal,
  ScheduleEntryInput,
} from "./schedule"
import { reportMissingTables } from "./store-tables"
import type { TextState } from "./texts"

export type {
  ChangeTexts,
  CreateEntryInput,
  LiveChange,
  PreviousDraft,
  PublishEntryInput,
  SaveDraftInput,
} from "./data"

/** Where a storefront has the entries of a store's own types, by the type. */
const pathsOfStore = (): Record<string, string> =>
  Object.fromEntries(
    storeTypesNow().flatMap(({ definition: { type, ofStore } }) =>
      ofStore ? [[type, ofStore.path]] : []
    )
  )

/*
 * Each public method is one of the module's, with Medusa's decorators on it. What it
 * does in the database is in the function with its name in `data`.
 *
 * Inside a transaction, rows are written with the internal services. A
 * generated method emits all events collected so far when it returns, which is
 * before the commit; the public method's `@EmitEvents()` emits them after it.
 */
export default class StorefrontStudioService extends MedusaService({
  ...models,
}) {
  protected readonly logger_: Logger
  private readonly updateCheck_ = new UpdateCheck()
  protected readonly options_: PluginOptions

  /** What the functions in `data` use of this service. */
  protected readonly internals_: Internals

  /** Medusa runs these, once every module is loaded. */
  __hooks = {
    onApplicationStart: async (): Promise<void> => {
      const defined = [...storeTypesNow(), ...this.storeBlocks_]
      reportClashes(defined, MedusaModule.getAllJoinerConfigs(), this.logger_)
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
    this.internals_ = makeInternals(container, {
      service: this,
      options: () => this.options_,
      inTransaction: (work, sharedContext) =>
        this.inTransaction_(work, sharedContext),
    })
  }

  protected get storeBlocks_(): readonly StoreBlock[] {
    return storeBlocksNow()
  }

  /**
   * Runs `work` in the transaction of the context, or in a new one. The functions in
   * `data` cannot have the decorator themselves, which Medusa has only for methods.
   */
  @InjectTransactionManager()
  protected async inTransaction_<Result>(
    work: (context: Context) => Promise<Result>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Result> {
    return await work(sharedContext)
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
    return await data.createEntry(this.internals_, input, sharedContext)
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
    return await data.addTranslationCounts(this.internals_, sharedContext)
  }

  /** The id of the entry that describes a record of Medusa, such as a product. */
  @InjectManager()
  async findRecordEntryId(
    type: string,
    recordId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | undefined> {
    return await data.findRecordEntryId(
      this.internals_,
      type,
      recordId,
      sharedContext
    )
  }

  /** The id of the entry that is used there, live or not. */
  @InjectManager()
  async findPlacedEntryId(
    slot: PlacementSlot,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string | undefined> {
    return await data.findPlacedEntryId(this.internals_, slot, sharedContext)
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
    await data.removeCreatedEntry(
      this.internals_,
      id,
      removeTexts,
      sharedContext
    )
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
    return await data.deleteEntry(
      this.internals_,
      id,
      removeTexts,
      sharedContext
    )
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
    return await data.publishEntry(this.internals_, input, sharedContext)
  }

  /** The content of a scheduled version, unless it was changed or taken away since. */
  @InjectManager()
  async retrieveScheduled(
    entryId: string,
    scheduledId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Draft> {
    return await data.retrieveScheduled(
      this.internals_,
      entryId,
      scheduledId,
      sharedContext
    )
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
    return await data.scheduleEntry(this.internals_, input, sharedContext)
  }

  /** Takes what is scheduled away, also when it was refused. What is live stays. */
  @InjectManager()
  @EmitEvents()
  async cancelSchedule(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ entry: EntryWith<Draft>; previous: PreviousSchedule }> {
    return await data.cancelSchedule(this.internals_, id, sharedContext)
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
    await data.undoSchedule(this.internals_, previous, sharedContext)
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
    return await data.changeEnd(this.internals_, id, endsAt, sharedContext)
  }

  /** Undoes `changeEnd`, unless the entry was published or its end changed since. */
  @InjectManager()
  @EmitEvents()
  async undoChangeEnd(
    previous: PreviousEnd,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await data.undoChangeEnd(this.internals_, previous, sharedContext)
  }

  /**
   * What has to go live now and what has to go offline, the earliest first. Without
   * what was refused.
   */
  @InjectManager()
  async listDue(
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ starts: Due[]; ends: Due[] }> {
    return await data.listDue(this.internals_, sharedContext)
  }

  /**
   * Keeps why something that was due did not happen, so that it is not tried again.
   * Returns whether it was still due: if not, nobody has to hear of it.
   */
  @InjectManager()
  @EmitEvents()
  async refuseDue(
    due: Pick<Due, "entry_id" | "version_id">,
    refusal: Refusal,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await data.refuseDue(this.internals_, due, refusal, sharedContext)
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
    return await data.unpublishEntry(this.internals_, id, isEnd, sharedContext)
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
    await data.undoLiveChange(
      this.internals_,
      previous,
      changeTexts,
      sharedContext
    )
  }

  /** The addresses that an entry had while it was live, the last one first. */
  @InjectManager()
  async listOldAddresses(
    entryId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<OldAddress[]> {
    return await data.listOldAddresses(this.internals_, entryId, sharedContext)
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
    return await data.fillOldAddresses(this.internals_, after, sharedContext)
  }

  /** What Medusa should have of an entry, as of one moment. Without a lock. */
  @InjectManager()
  async readTextState(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<TextState> {
    return await data.readTextState(this.internals_, id, sharedContext)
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
    return await data.changeTexts(
      this.internals_,
      change,
      changeTexts,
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
    return await data.saveDraft(this.internals_, input, sharedContext)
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
    await data.undoSaveDraft(this.internals_, previous, sharedContext)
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
    return await data.retrieveEntry(this.internals_, id, sharedContext)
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
    return await data.listVersions(
      this.internals_,
      entryId,
      page,
      sharedContext
    )
  }

  /** A published version with its content, as it was when it was published. */
  @InjectManager()
  async retrieveVersion(
    entryId: string,
    number: number,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Version> {
    return await data.retrieveVersion(
      this.internals_,
      entryId,
      number,
      sharedContext
    )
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
    return await data.findPreview(
      this.internals_,
      id,
      number,
      channelIds,
      sharedContext
    )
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
    return await data.listEntries(
      this.internals_,
      filters,
      page,
      locales,
      sharedContext
    )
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
    return await data.listRecordIds(
      this.internals_,
      type,
      statuses,
      sharedContext
    )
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
    return await data.listRecordEntries(
      this.internals_,
      type,
      recordIds,
      locales,
      sharedContext
    )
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
    return await data.findLiveEntry(
      this.internals_,
      type,
      slug,
      channelIds,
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
    return await data.isLiveAt(
      this.internals_,
      type,
      slug,
      channelIds,
      locale,
      sharedContext
    )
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
    return await data.findMovedEntryId(
      this.internals_,
      type,
      slug,
      channelIds,
      locale,
      sharedContext
    )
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
    return await data.findLiveEntryById(
      this.internals_,
      id,
      channelIds,
      locale,
      sharedContext
    )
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
    return await data.findLiveRecordEntry(
      this.internals_,
      type,
      recordId,
      locale,
      sharedContext
    )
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
    return await data.findHomepage(
      this.internals_,
      channelIds,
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
    return await data.findLiveRoleEntry(
      this.internals_,
      type,
      channelIds,
      locale,
      place,
      sharedContext
    )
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
    return await data.listLiveEntries(
      this.internals_,
      type,
      channelIds,
      locale,
      page,
      sharedContext
    )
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
    return await data.removeProduct(
      this.internals_,
      productId,
      isThere,
      sharedContext
    )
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
    return await data.removeProductFrom(
      this.internals_,
      entryId,
      productId,
      isThere,
      sharedContext
    )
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
    return await data.copyDefault(this.internals_, type, sharedContext)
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
    return await data.copyOther(this.internals_, type, id, sharedContext)
  }

  /** The content of a new entry that duplicates this one's draft. */
  @InjectManager()
  async copyContent(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ type: string; content: DraftContent }> {
    return await data.copyContent(this.internals_, id, sharedContext)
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
    return await data.checkAddresses(this.internals_, entry, sharedContext)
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
    return await data.listPlacements(this.internals_, page, sharedContext)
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
    return await data.setPlacement(this.internals_, input, sharedContext)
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
    return await data.removePlacement(this.internals_, id, sharedContext)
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
    return await data.removeChannelPlacements(
      this.internals_,
      channelId,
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
    return await data.listOwnRoles(this.internals_, channelId, sharedContext)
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
    await data.undoPlacementChange(this.internals_, previous, sharedContext)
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
    return await data.listRedirects(
      this.internals_,
      filters,
      page,
      sharedContext
    )
  }

  /** As `listRedirects`, but only their ids, so that a page can be much larger. */
  @InjectManager()
  async listRedirectIds(
    filters: RedirectFilters,
    page: { order: RedirectOrder; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ ids: string[]; count: number }> {
    return await data.listRedirectIds(
      this.internals_,
      filters,
      page,
      sharedContext
    )
  }

  /** `undefined` when there is none, or none any more. */
  @InjectManager()
  async findRedirect(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Redirect | undefined> {
    return await data.findRedirect(this.internals_, id, sharedContext)
  }

  /** The ids of the redirects that are only for this channel. */
  @InjectManager()
  async listChannelRedirectIds(
    channelId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    return await data.listChannelRedirectIds(
      this.internals_,
      channelId,
      sharedContext
    )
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
    return await data.findRedirectFrom(
      this.internals_,
      address,
      channelIds,
      sharedContext
    )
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
    return await data.createRedirects(this.internals_, input, sharedContext)
  }

  /** Changes redirects, as `createRedirects` adds them. Also returns the old ones. */
  @InjectManager()
  @EmitEvents()
  async updateRedirects(
    changes: RedirectChange[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ redirects: Redirect[]; previous: PreviousRedirect[] }> {
    return await data.updateRedirects(this.internals_, changes, sharedContext)
  }

  /** What an import of these redirects would do now. It changes nothing. */
  @InjectManager()
  async previewRedirectImport(
    redirects: ImportedRedirect[],
    others: LeftOut[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImportSummary> {
    return await data.previewRedirectImport(
      this.internals_,
      redirects,
      others,
      sharedContext
    )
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
    return await data.importRedirects(
      this.internals_,
      redirects,
      others,
      sharedContext
    )
  }

  /** Deletes redirects for good, and returns them. */
  @InjectManager()
  @EmitEvents()
  async deleteRedirects(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<PreviousRedirect[]> {
    return await data.deleteRedirects(this.internals_, ids, sharedContext)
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
    await data.undoRedirectChange(this.internals_, change, sharedContext)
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
    return await data.addFormMessage(this.internals_, input, sharedContext)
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
    return await data.listFormMessages(
      this.internals_,
      filters,
      page,
      sharedContext
    )
  }

  /** As `listFormMessages`, but only their ids, so that a page can be much larger. */
  @InjectManager()
  async listFormMessageIds(
    filters: FormMessageFilters,
    page: { order: FormMessageOrder; offset: number; limit: number },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ ids: string[]; count: number }> {
    return await data.listFormMessageIds(
      this.internals_,
      filters,
      page,
      sharedContext
    )
  }

  /** `undefined` when there is none, or none any more. */
  @InjectManager()
  async findFormMessage(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FormMessage | undefined> {
    return await data.findFormMessage(this.internals_, id, sharedContext)
  }

  /** Deletes a message for good. Returns whether there was one. */
  @InjectManager()
  @EmitEvents()
  async deleteFormMessage(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await data.deleteFormMessage(this.internals_, id, sharedContext)
  }

  /** Deletes messages for good, all or none. Returns their ids. */
  @InjectManager()
  @EmitEvents()
  async deleteFormMessages(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    return await data.deleteFormMessages(this.internals_, ids, sharedContext)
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
    return await data.deleteOldFormMessages(
      this.internals_,
      limit,
      sharedContext
    )
  }

  /** Adds an image whose file is stored. The file must have been checked. */
  @InjectManager()
  @EmitEvents()
  async addImage(
    input: NewImage,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImageDetails> {
    return await data.addImage(this.internals_, input, sharedContext)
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
    return await data.listImages(this.internals_, filters, page, sharedContext)
  }

  @InjectManager()
  async retrieveImage(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<ImageDetails> {
    return await data.retrieveImage(this.internals_, id, sharedContext)
  }

  /** The type's own fields of the last version that was published. */
  @InjectManager()
  async lastPublishedFields(
    id: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<Record<string, unknown> | undefined> {
    return await data.lastPublishedFields(this.internals_, id, sharedContext)
  }

  /** The ones of these entries that exist, whether they are live or not. */
  @InjectManager()
  async findEntryTypes(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ id: string; type: string }[]> {
    return await data.findEntryTypes(this.internals_, ids, sharedContext)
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
    return await data.findReachableEntries(
      this.internals_,
      ids,
      channelIds,
      locale,
      sharedContext
    )
  }

  /** What the admin's screens tell of the ones of these entries that exist. */
  @InjectManager()
  async findLinkedEntries(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<LinkedEntry[]> {
    return await data.findLinkedEntries(this.internals_, ids, sharedContext)
  }

  /** The entries that are live at these addresses, in any channel and any language. */
  @InjectManager()
  async findEntriesAt(
    addresses: { type: string; slug: string }[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ type: string; slug: string; id: string }[]> {
    return await data.findEntriesAt(this.internals_, addresses, sharedContext)
  }

  /** The ones of these images that exist. */
  @InjectManager()
  async findImageIds(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    return await data.findImageIds(this.internals_, ids, sharedContext)
  }

  /** What a storefront gets of these images, for those that exist. */
  @InjectManager()
  async findStoreImages(
    ids: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<(StoreImage & { id: string })[]> {
    return await data.findStoreImages(this.internals_, ids, sharedContext)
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
    return await data.findLiveImageEntries(this.internals_, id, sharedContext)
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
    return await data.changeImage(this.internals_, id, change, sharedContext)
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
    return await data.deleteImage(
      this.internals_,
      id,
      removeTexts,
      sharedContext
    )
  }
}
