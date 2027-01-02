import type { ContentError, DraftContent } from "../../../definitions"
import { isItems, listsIn } from "../../../definitions/items"
import { withoutReplaces } from "../../../definitions/replaces"
import {
  idsByKey,
  itemsOf,
  mapThings,
  withIds,
  withItemKeys,
  withItems,
  withKey,
  withNewKey,
  withoutItemKeys,
  withoutKeys,
  type EditedBlock,
  type EditedItem,
  type EditedValues,
  type ListOwner,
} from "./blocks"
import {
  differingPaths,
  differingValues,
  originalPath,
  ownPath,
  partOf,
  partsOf,
  translationOf,
  withParts,
  type DraftParts,
  type EditedContent,
} from "./draft-parts"
import { isSame } from "./is-same"
import type { MedusaEdit } from "./medusa-edits"
import type { ScheduledTimes } from "../schedule"
import { isSameDraft } from "./same-draft"
import { UndoList } from "./undo"
import { toText } from "./to-text"

/** How long a pause in typing starts a save, in milliseconds. */
export const SAVE_DELAY = 500

/**
 * How long after a lost connection saving is tried again, in milliseconds. Each
 * time it is lost again, it is twice as long, up to the last one.
 */
export const FIRST_RETRY_DELAY = 2_000
export const LAST_RETRY_DELAY = 30_000

/** A draft that the server has. A save is based on its revision. */
export type StoredDraft = DraftContent & {
  revision: number
  /** `null` when it was no user, such as an API key. */
  saved_by: { id: string; name: string } | null
}

/** An entry as the server has it. `published` is live just as its draft is. */
type StoredEntry = {
  status: "draft" | "published" | "changed"
  draft: StoredDraft
  /** `null` when it is not known what was edited in Medusa. */
  medusa_edits: MedusaEdit[] | null
  /** What goes live later, if anything. */
  scheduled?: {
    revision: number
    starts_at: string
    ends_at: string | null
  } | null
}

/** Why a draft is not saved or not published, or a version is not restored. */
export type SaveFailure =
  /**
   * The connection was lost, or the server broke. It `mayBeStored` when the
   * request could have reached the server.
   */
  | { reason: "no_answer"; mayBeStored: boolean }
  /** Someone else saved first, or something without a name. */
  | { reason: "conflict"; savedBy: string | null }
  | { reason: "deleted" }
  | { reason: "signed_out" }
  /** The same draft would be refused again. */
  | { reason: "refused"; error: { code?: string; message: string } }

/**
 * Creates the entry, or saves the one that is given. Gives errors when the
 * server refused the content, which then changed nothing. The warnings are what
 * a publish would refuse. It never throws.
 */
export type SendDraft<Entry> = (
  content: DraftContent,
  entry: Entry | undefined
) => Promise<
  | { entry: Entry; warnings?: ContentError[] }
  | { errors: ContentError[] }
  | { failure: SaveFailure }
>

/**
 * Creates the entry with an empty draft, or gives the one that is there already, so
 * that it can be repeated. It never throws.
 */
export type CreateEntry<Entry> = () => Promise<
  { entry: Entry } | { failure: SaveFailure }
>

/** Makes the entry's draft live, with answers like those to a save. */
export type PublishDraft<Entry> = (
  entry: Entry
) => Promise<
  { entry: Entry } | { errors: ContentError[] } | { failure: SaveFailure }
>

/** Makes the entry's draft go live later, with answers like those to a publish. */
export type ScheduleDraft<Entry> = (
  entry: Entry,
  times: ScheduledTimes
) => ReturnType<PublishDraft<Entry>>

/** Makes a published version the entry's draft, with answers like those to a save. */
export type RestoreVersion<Entry> = (
  entry: Entry,
  number: number
) => ReturnType<SendDraft<Entry>>

/** Reads the entry as it is stored now. It never throws. */
export type ReadEntry<Entry> = (
  entry: Entry
) => Promise<{ entry: Entry } | { failure: SaveFailure }>

/** Reads what a published version of the entry has. It never throws. */
export type ReadVersion<Entry> = (
  entry: Entry,
  number: number
) => Promise<{ content: DraftContent } | { failure: SaveFailure }>

export type DraftState<Entry> = {
  /** As the server last answered. Missing until it is stored. */
  entry: Entry | undefined
  /** What the screen shows, also what is not saved yet. */
  content: EditedContent
  /** What the changes on the screen are based on. */
  stored: EditedContent
  /** By path, why the server refused what the screen shows there. */
  refused: Record<string, ContentError>
  /** What a publish would refuse in the draft that is stored, if that is known. */
  warnings: ContentError[]
  /**
   * What the last publish refused, and the content that it was about. Its paths
   * are the server's.
   */
  unpublished: { errors: ContentError[]; content: EditedContent } | undefined
  /**
   * `incomplete` when all is saved but the refused values. `live` when it was
   * just published, until the next change.
   */
  progress:
    | "saved"
    | "saving"
    | "incomplete"
    | "failed"
    | "publishing"
    | "scheduling"
    | "restoring"
    | "live"
  /**
   * Why the last save, publish or restore failed. It stays until there is another
   * answer, also while saving is tried again by itself. A new entry is
   * `maybe_created` when the answer was lost: sent again, there could be two.
   */
  failure: SaveFailure | { reason: "maybe_created" } | undefined
  /**
   * What the failure stopped. `maybe_publish` when the answer to a publish was
   * lost, so that the entry can be live or not, and `maybe_restore` when that to a
   * restore was, so that the draft can be another one.
   */
  failed:
    | "save"
    | "publish"
    | "maybe_publish"
    | "schedule"
    | "restore"
    | "maybe_restore"
  /** Whether another draft may take the place of this one. Do not change it then. */
  isRestoring: boolean
  /** The last version that became the draft. Another object each time. */
  restored: { number: number } | undefined
  /** Whether there is a change that the failure keeps from being saved. */
  isBlocked: boolean
  canUndo: boolean
  canRedo: boolean
}

type UpdateBlocks = (blocks: EditedBlock[]) => EditedBlock[]
export type UpdateItems = (items: EditedItem[]) => EditedItem[]

/**
 * Whether the server would refuse to go back from `after` to `before`, because that
 * has something which it only keeps where it is stored.
 */
type IsForGood = (
  before: EditedContent,
  after: EditedContent,
  stored: EditedContent
) => boolean

/** What an undo or a redo did. */
export type Undone = {
  /** Where, as `change`, `changeBlocks` and `changeItems` were told it. */
  path: string
  before: EditedContent
  after: EditedContent
}

/**
 * Holds a draft while it is edited, and saves it by itself: one save at a time,
 * a short while after the last change, and only when something differs. A value
 * that the server refuses stays on the screen, and the rest is saved without it.
 *
 * When an answer is lost, it reads the entry before it saves again, so that its
 * own save does not look like someone else's. It publishes or restores a version
 * only when it is told to, never again by itself.
 *
 * It has the one list of changes to undo. An undo is a change of the draft like any
 * other, and is saved like one.
 */
export class DraftStore<Entry extends StoredEntry> {
  private entry: Entry | undefined
  private stored: EditedContent
  private content: EditedContent
  private readonly empty: DraftContent
  private readonly create: CreateEntry<Entry> | undefined
  private readonly send: SendDraft<Entry>
  private readonly publishDraft: PublishDraft<Entry>
  private readonly scheduleDraft: ScheduleDraft<Entry> | undefined
  private readonly restoreVersion: RestoreVersion<Entry>
  private readonly read: ReadEntry<Entry>
  private readonly readVersion: ReadVersion<Entry>
  private readonly isForGood: IsForGood
  private readonly withEveryField: (content: DraftContent) => DraftContent

  private readonly changes = new UndoList()
  /**
   * By their keys, those of all blocks and items that were ever stored. One that
   * comes back can have been taken out before its id was known.
   */
  private readonly ids = new Map<string, string>()

  private readonly refusals = new Map<
    string,
    { value: unknown; error: ContentError }
  >()
  private failure: DraftState<Entry>["failure"]
  private failed: DraftState<Entry>["failed"] = "save"
  /** Whether the last attempt left changes behind. It is until one does not. */
  private isBlocked = false
  /** That a publish did not happen, to be told once the changes are saved. */
  private untold: DraftState<Entry>["failure"]
  /** What was sent since the last answer. Any one of them can be stored. */
  private unanswered: EditedContent[] = []
  /** Whether the answer to a publish was lost. The entry can be live. */
  private isPublishLost = false
  /** The version that is the draft or not, because the answer to that was lost. */
  private lostRestore: number | undefined
  /** Whether any of that could have been done since the entry was read. */
  private mustRead = false

  private warnings: ContentError[] = []
  private unpublished: DraftState<Entry>["unpublished"]
  private isJustPublished = false
  private restored: DraftState<Entry>["restored"]
  private hasSucceeded = false

  /** Until the pause in typing is long enough. */
  private timer: ReturnType<typeof setTimeout> | undefined
  /** Until saving is tried again after a lost connection. */
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private retries = 0
  private isOpen = false
  private running: Promise<void> | undefined
  /** The publish or the restore that is running, with the saves before it. */
  private task:
    | {
        progress: "publishing" | "scheduling" | "restoring"
        done: Promise<void>
      }
    | undefined

  private state: DraftState<Entry>
  private readonly listeners = new Set<() => void>()

  constructor(options: {
    entry: Entry | undefined
    /** What a new entry starts from. */
    empty: DraftContent
    /**
     * For a new entry that is created before its content is sent. By default, `send`
     * creates it with that.
     */
    create?: CreateEntry<Entry>
    send: SendDraft<Entry>
    publish: PublishDraft<Entry>
    /** By default, nothing can be scheduled. */
    schedule?: ScheduleDraft<Entry>
    restore: RestoreVersion<Entry>
    read: ReadEntry<Entry>
    readVersion: ReadVersion<Entry>
    /** By default, every change can be undone. */
    isForGood?: IsForGood
    /**
     * Fills in the fields that are missing, as the server does with content from
     * before its definitions had them. By default, none are.
     */
    withEveryField?: (content: DraftContent) => DraftContent
  }) {
    this.entry = options.entry
    this.empty = options.empty
    this.stored = contentOf(options.entry?.draft ?? options.empty)
    this.content = this.stored
    this.create = options.create
    this.send = options.send
    this.publishDraft = options.publish
    this.scheduleDraft = options.schedule
    this.restoreVersion = options.restore
    this.read = options.read
    this.readVersion = options.readVersion
    this.isForGood = options.isForGood ?? (() => false)
    this.withEveryField = options.withEveryField ?? ((content) => content)
    this.learnIds()
    this.state = this.toState()
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getState = (): DraftState<Entry> => this.state

  /**
   * From now on, saving is tried again by itself after a lost connection. The
   * function that it gives ends that, and whatever waits to be saved.
   */
  open(): () => void {
    this.isOpen = true
    return () => this.giveUp()
  }

  /**
   * Ends saving by itself, also when the connection comes back: whoever leaves
   * without saving does not want it any more, and the screen is there a bit longer.
   */
  giveUp(): void {
    this.isOpen = false
    this.clearTimers()
  }

  /**
   * Changes what the screen shows, and saves it after a pause. The first of the
   * parts is the field where it happened. What `isTyped` there without a long pause
   * is undone at once.
   */
  change(parts: DraftParts, isTyped = false): void {
    const [path = ""] = Object.keys(parts)
    this.edit(withParts(this.content, parts), path, isTyped)
  }

  /**
   * Changes the translation at a path of `translationPath`. It is then made from
   * the original as that is now, so the value that it has already is only marked
   * as still correct. An empty one is removed, unless it takes the place of a text
   * in Medusa: of the one that is given, or else of the one that it did before.
   */
  translate(
    path: string,
    value: string,
    replaces = translationOf(this.content, path)?.replaces,
    isTyped = false
  ): void {
    const isMissing = value.trim() === "" && !replaces
    this.change(
      {
        [path]: isMissing
          ? null
          : {
              value,
              original: this.savedOriginal(path),
              ...(replaces !== undefined && { replaces }),
            },
      },
      isTyped
    )
  }

  /**
   * Settles a text that was edited in Medusa: what the draft has there, or that it
   * has nothing, stays as it is and takes the place of `medusa` on a publish.
   */
  keepOver(path: string, medusa: string): void {
    const { value, original } = translationOf(this.content, path) ?? {
      value: "",
      original: this.savedOriginal(path),
    }
    this.change({ [path]: { value, original, replaces: medusa } })
  }

  /**
   * Settles it the other way round: Medusa's text, as a draft stores it, is the
   * translation of the original as that is now. An empty one is none.
   */
  takeOver(path: string, text: string): void {
    this.change({
      [path]:
        text === "" ? null : { value: text, original: this.savedOriginal(path) },
    })
  }

  /** Reads again what was edited in Medusa, and nothing else of the entry. */
  async readEdits(): Promise<void> {
    const { entry } = this
    if (!entry) {
      return
    }
    const result = await this.read(entry)
    // The answer to a save has them too, and is newer.
    if (this.entry === entry) {
      const medusa_edits =
        "entry" in result ? result.entry.medusa_edits : null
      this.entry = { ...entry, medusa_edits }
      this.update()
    }
  }

  /** As it is on the screen, or as it is stored while that one is refused. */
  private savedOriginal(path: string): string {
    const original = originalPath(path)
    const source = this.isRefused(original) ? this.stored : this.content
    return toText(partOf(source, original))
  }

  /**
   * Adds, moves or removes blocks, and saves that after a pause. `path` is the
   * `blockPath` of the one that it is about.
   */
  changeBlocks(update: UpdateBlocks, path = "blocks"): void {
    this.edit(this.withBlocks(update), path)
  }

  /**
   * The same for the items of a list, which a block has or the entry itself. `list` is
   * the path of the list, and `path` the `itemPath` of the item that it is about.
   */
  changeItems(list: string, update: UpdateItems, path = list): void {
    this.edit(this.withList(list, update), path)
  }

  /**
   * Whether that takes out what the server would refuse as new, so that it cannot be
   * undone. Whoever does it is asked first.
   */
  willBeForGood(update: UpdateBlocks): boolean {
    return this.isForGood(this.content, this.withBlocks(update), this.stored)
  }

  willItemsBeForGood(list: string, update: UpdateItems): boolean {
    return this.isForGood(
      this.content,
      this.withList(list, update),
      this.stored
    )
  }

  private withBlocks(update: UpdateBlocks): EditedContent {
    return { ...this.content, blocks: update(this.content.blocks) }
  }

  private withList(list: string, update: UpdateItems): EditedContent {
    const items = partOf(this.content, list) as EditedValues[string]
    return withParts(this.content, {
      [list]: update(isItems(items) ? items : []),
    })
  }

  private edit(content: EditedContent, path: string, isTyped = false): void {
    if (this.isForGood(this.content, content, this.stored)) {
      this.changes.startAgain(isTyped ? path : undefined)
    } else {
      this.changes.add(path, this.content, content, isTyped)
    }
    this.show(content)
  }

  /**
   * Takes back the last change, also one that is saved or live already, and saves
   * the draft without it. Gives what it did, or `undefined` when there is none.
   */
  undo(): Undone | undefined {
    return this.take(this.changes.undo(this.content))
  }

  redo(): Undone | undefined {
    return this.take(this.changes.redo(this.content))
  }

  private take(change: ReturnType<UndoList["undo"]>): Undone | undefined {
    if (!change) {
      return undefined
    }
    const { path, content } = change
    const before = this.content
    this.show(withIds(content, this.ids))
    return { path, before, after: this.content }
  }

  private learnIds(): void {
    for (const [key, id] of idsByKey(this.stored)) {
      this.ids.set(key, id)
    }
  }

  private show(content: EditedContent): void {
    this.content = content
    this.isJustPublished = false
    clearTimeout(this.timer)
    this.timer = undefined
    // A publish saves by itself what is changed before it or during it.
    if (!this.isStopped() && !this.task) {
      if (this.hasMoreToSend()) {
        this.timer = setTimeout(() => void this.run(), SAVE_DELAY)
      } else if (!this.running) {
        // What could not be saved was undone.
        this.clearTimers()
        this.succeed()
      }
    }
    this.update()
  }

  /**
   * Whether the server may have something else than the screen. That is so during
   * every save: a change that was undone meanwhile is still on its way. A publish
   * and a restore count too, because their answer is worth waiting for.
   */
  isUnsaved(): boolean {
    return this.isBusy() || this.hasUnsaved()
  }

  /** Whether it is being published, or a version is being restored. */
  isBusy(): boolean {
    return this.task !== undefined
  }

  /** Whether the last of those was done, also when the draft was changed since. */
  didSucceed(): boolean {
    return this.hasSucceeded
  }

  private hasUnsaved(): boolean {
    return (
      this.running !== undefined ||
      (this.mustRead && this.unanswered.length > 0) ||
      this.changedPaths().length > 0
    )
  }

  /**
   * Saves at once, or after the save that is running. Not when saving has
   * stopped, because only `replace` or `createAgain` can go on from there.
   */
  async save(): Promise<void> {
    if (!this.isStopped()) {
      this.failure = undefined
    }
    await this.run()
  }

  /** The connection is back, so what waits for it does not have to any longer. */
  retry(): void {
    this.retries = 0
    if (this.isOpen && this.failure?.reason === "no_answer") {
      void this.run()
    }
  }

  /** Creates the entry once more, although there may be one already. */
  async createAgain(): Promise<void> {
    if (this.failure?.reason === "maybe_created") {
      this.failure = undefined
      await this.run()
    }
  }

  /** Goes on from a newer draft. What was not saved is gone, and so is what to undo. */
  replace(entry: Entry): void {
    this.clearTimers()
    this.entry = entry
    // So that the blocks and items that are open stay open.
    this.stored = contentBeside(entry.draft, this.content)
    this.content = this.stored
    this.learnIds()
    this.changes.startAgain()
    this.refusals.clear()
    this.unanswered = []
    this.isPublishLost = false
    this.lostRestore = undefined
    this.mustRead = false
    this.isBlocked = false
    this.untold = undefined
    this.warnings = []
    this.unpublished = undefined
    this.isJustPublished = false
    this.failure = undefined
    this.update()
  }

  /**
   * Saves what the screen shows, and tells whether there is something to publish
   * then. If not, the state tells why.
   */
  async prepare(): Promise<boolean> {
    return (await this.settle()) && this.entry?.status !== "published"
  }

  /**
   * Saves what the screen shows, and tells whether that and nothing else is the
   * draft that is stored. If not, the state tells why.
   */
  async settle(): Promise<boolean> {
    return (await this.finish()) && this.isSettled()
  }

  private isSettled(): boolean {
    return (
      this.entry !== undefined &&
      !this.isStopped() &&
      !this.isPublishLost &&
      this.lostRestore === undefined
    )
  }

  /**
   * Saves what the screen shows and makes it live, unless it cannot be saved or
   * saving has stopped. The state then tells what came of it.
   */
  publish(): Promise<void> {
    return this.start("publishing", () => this.publishAll())
  }

  /** The same for later, and tells whether it is scheduled. */
  async schedule(times: ScheduledTimes): Promise<boolean> {
    await this.start("scheduling", () => this.scheduleAll(times))
    return this.didSucceed()
  }

  /**
   * Takes over how far the entry is, which a change beside its draft has answered, or
   * the time that has come. What is typed and not saved stays.
   */
  takeNews(entry: Entry): void {
    if (!this.entry || this.task) {
      return
    }
    if (
      entry.draft.revision === this.entry.draft.revision &&
      this.running === undefined &&
      !this.mustRead
    ) {
      // The draft too, because a publish fills in what is missing.
      const { warnings } = this
      this.accept(entry, this.stored)
      this.warnings = warnings
    } else {
      // Another draft is for the next save to find. What was read before our last save
      // does not know that one yet.
      const { draft, medusa_edits } = this.entry
      const isOlder = entry.draft.revision < draft.revision
      const status =
        isOlder && entry.status === "published" ? "changed" : entry.status
      this.entry = { ...entry, status, draft, medusa_edits }
    }
    this.update()
  }

  /**
   * Saves what the screen shows and puts a published version in its place, unless
   * it cannot be saved. The state then tells what came of it.
   */
  restore(number: number): Promise<void> {
    return this.start("restoring", () => this.restoreAll(number))
  }

  /** One at a time: what is running is not started again. */
  private start(
    progress: "publishing" | "scheduling" | "restoring",
    doAll: () => Promise<void>
  ): Promise<void> {
    if (!this.task) {
      this.hasSucceeded = false
      const done = doAll().finally(() => {
        this.task = undefined
        this.takeStock()
        if (this.failure === undefined && this.hasMoreToSend()) {
          // It was changed during the publish.
          void this.run()
        } else if (this.retryTimer === undefined) {
          this.waitForConnection()
        }
        this.update()
      })
      this.task = { progress, done }
      this.update()
    }
    return this.task.done
  }

  private async restoreAll(number: number): Promise<void> {
    let isDone = false
    while (
      !isDone &&
      (await this.saveAll()) &&
      this.isSettled() &&
      this.entry
    ) {
      // What comes of this one counts.
      this.untold = undefined
      isDone = await this.restoreOnce(this.entry, number)
    }
  }

  /** Not done when the same draft has a new revision, on which it is based then. */
  private async restoreOnce(entry: Entry, number: number): Promise<boolean> {
    const result = await this.restoreVersion(entry, number)
    if ("entry" in result) {
      this.takeRestored(result.entry, number, result.warnings)
      return true
    }
    this.failed = "restore"
    if ("errors" in result) {
      const [error = { message: "" }] = result.errors
      this.failure = { reason: "refused", error }
      return true
    }
    const { failure } = result
    if (failure.reason === "conflict") {
      if (await this.takeOverOwn(entry)) {
        return false
      }
      // It can be an earlier restore of the same version, which arrived late.
      const found = await this.compare(entry, number)
      if ("isVersion" in found) {
        this.takeRestored(found.entry, number)
        return true
      }
    }
    this.failure = failure
    if (failure.reason === "deleted") {
      this.forgetStored()
    } else if (failure.reason === "no_answer" && failure.mayBeStored) {
      this.lostRestore = number
      this.mustRead = true
      await this.findRestored(entry, number)
    }
    return true
  }

  private takeRestored(
    entry: Entry,
    number: number,
    warnings: ContentError[] = []
  ): void {
    this.replace(entry)
    this.failed = "save"
    this.warnings = warnings
    this.restored = { number }
    this.hasSucceeded = true
    this.update()
  }

  /** Finds out whether a restore without an answer has changed the draft. */
  private async findRestored(entry: Entry, number: number): Promise<void> {
    const found = await this.compare(entry, number)
    if ("failure" in found) {
      this.failed = "maybe_restore"
      this.failure = found.failure
      if (found.failure.reason === "deleted") {
        this.failed = "restore"
        this.lostRestore = undefined
        this.forgetStored()
      }
      return
    }
    if ("isVersion" in found) {
      this.takeRestored(found.entry, number)
      return
    }
    this.mustRead = false
    this.lostRestore = undefined
    this.failed = "restore"
    if ("own" in found) {
      if (found.entry.draft.revision !== entry.draft.revision) {
        this.accept(found.entry, found.own)
      }
      this.failure = { reason: "no_answer", mayBeStored: false }
    } else {
      this.failure = {
        reason: "conflict",
        savedBy: found.entry.draft.saved_by?.name ?? null,
      }
    }
  }

  /**
   * What is stored now, after a request to restore a version: the draft from before
   * it, the version, or someone else's draft.
   */
  private async compare(
    entry: Entry,
    number: number
  ): Promise<
    | { entry: Entry; own: EditedContent }
    | { entry: Entry; isVersion: true }
    | { entry: Entry }
    | { failure: SaveFailure }
  > {
    const read = await this.read(entry)
    if ("failure" in read) {
      return read
    }
    const { draft } = read.entry
    if (draft.revision === entry.draft.revision) {
      return { entry: read.entry, own: this.stored }
    }
    const version = await this.readVersion(entry, number)
    if ("failure" in version) {
      return version
    }
    // First, because the draft from before it can be the same.
    if (this.isStoredAs(draft, contentOf(withoutReplaces(version.content)))) {
      return { entry: read.entry, isVersion: true }
    }
    const own = this.findOwn(read.entry)
    return { entry: read.entry, ...(own && { own }) }
  }

  private async publishAll(): Promise<void> {
    if (this.isPublishLost) {
      await this.save()
      if (this.isPublishLost) {
        return
      }
    }
    // What comes of this one counts.
    this.untold = undefined
    let isDone = false
    while (
      !isDone &&
      (await this.saveAll()) &&
      this.failure === undefined &&
      this.entry &&
      this.entry.status !== "published"
    ) {
      isDone = await this.publishOnce(this.entry)
    }
    this.hasSucceeded = this.entry?.status === "published"
    this.isJustPublished = this.hasSucceeded && !this.hasUnsaved()
  }

  /** Not done when the same draft has a new revision, which is then published. */
  private async publishOnce(entry: Entry): Promise<boolean> {
    const { content } = this
    const result = await this.publishDraft(entry)
    if ("entry" in result) {
      this.accept(result.entry, content)
      this.changes.forgetReplaces()
      return true
    }
    if ("errors" in result) {
      this.unpublished = { errors: result.errors, content }
      if (result.errors.some(({ code }) => code === "changed_in_medusa")) {
        // It can be newer than the last save, and has to be shown to be settled.
        await this.readEdits()
      }
      return true
    }
    const { failure } = result
    if (failure.reason === "conflict" && (await this.takeOverOwn(entry))) {
      return false
    }
    this.failure = failure
    this.failed = "publish"
    if (failure.reason === "deleted") {
      this.forgetStored()
    } else if (failure.reason === "no_answer" && failure.mayBeStored) {
      this.isPublishLost = true
      this.mustRead = true
      await this.readAgain(entry)
    }
    return true
  }

  private async scheduleAll(times: ScheduledTimes): Promise<void> {
    this.untold = undefined
    let isDone = false
    while (!isDone && (await this.saveAll()) && this.isSettled() && this.entry) {
      isDone = await this.scheduleOnce(this.entry, times)
    }
  }

  /** Not done when the same draft has a new revision, which is then scheduled. */
  private async scheduleOnce(
    entry: Entry,
    times: ScheduledTimes
  ): Promise<boolean> {
    const { content } = this
    const result = await this.scheduleDraft?.(entry, times)
    if (!result) {
      return true
    }
    if ("errors" in result) {
      this.unpublished = { errors: result.errors, content }
      if (result.errors.some(({ code }) => code === "changed_in_medusa")) {
        await this.readEdits()
      }
      return true
    }
    if ("failure" in result) {
      const { failure } = result
      if (failure.reason === "conflict" && (await this.takeOverOwn(entry))) {
        return false
      }
      // Sent again, it would only take the place of itself. So it is looked for once.
      const found =
        failure.reason === "no_answer" && failure.mayBeStored
          ? await this.read(entry)
          : undefined
      if (!found || "failure" in found || !isScheduledAs(found.entry, entry, times)) {
        this.failure = failure
        this.failed = "schedule"
        if (failure.reason === "deleted") {
          this.forgetStored()
        }
        return true
      }
      this.accept(found.entry, content)
    } else {
      this.accept(result.entry, content)
    }
    this.unpublished = undefined
    this.hasSucceeded = true
    return true
  }

  /** Nothing of a deleted entry is stored any more, so all of it can be copied. */
  private forgetStored(): void {
    this.stored = contentOf(this.empty)
  }

  /**
   * Whether what is stored now is a save of our own, although its revision is
   * newer: one that arrived late, or that the server undid.
   */
  private async takeOverOwn(entry: Entry): Promise<boolean> {
    const result = await this.read(entry)
    if (
      "failure" in result ||
      result.entry.draft.revision === entry.draft.revision
    ) {
      return false
    }
    const own = this.findOwn(result.entry)
    if (own) {
      this.accept(result.entry, own)
    }
    return own !== undefined
  }

  /** Whether trying again, or another change, cannot help. */
  private isStopped(): boolean {
    return (
      this.failure !== undefined &&
      ["conflict", "deleted", "maybe_created"].includes(this.failure.reason)
    )
  }

  private clearTimers(): void {
    clearTimeout(this.timer)
    clearTimeout(this.retryTimer)
    this.timer = undefined
    this.retryTimer = undefined
  }

  private async run(): Promise<void> {
    this.clearTimers()
    if (!this.running && !this.isStopped() && this.hasMoreToSend()) {
      this.running = this.sendAll().finally(() => {
        this.running = undefined
        this.takeStock()
        this.waitForConnection()
        this.update()
      })
    }
    this.update()
    await this.running
  }

  /** After an attempt to save or to publish. */
  private takeStock(): void {
    this.isBlocked =
      this.failure !== undefined && this.changedPaths().length > 0
  }

  /** All is saved. That an earlier publish did not happen is told only now. */
  private succeed(): void {
    this.failure = this.untold
    this.failed = this.untold ? "publish" : "save"
    this.untold = undefined
  }

  private waitForConnection(): void {
    if (this.failure?.reason !== "no_answer") {
      this.retries = 0
    } else if (this.isOpen) {
      const delay = Math.min(
        FIRST_RETRY_DELAY * 2 ** this.retries++,
        LAST_RETRY_DELAY
      )
      this.retryTimer = setTimeout(() => void this.run(), delay)
    }
  }

  /**
   * Saves also what is typed meanwhile, and tells whether all of it is saved. A
   * publish or a restore that is running is done then too. Why it failed stays in
   * the state, where another save would replace it.
   */
  async finish(): Promise<boolean> {
    if (this.task) {
      await this.task.done
      if (this.failure !== undefined) {
        return !this.hasUnsaved()
      }
    }
    return await this.saveAll()
  }

  private async saveAll(): Promise<boolean> {
    do {
      await this.save()
    } while (this.failure === undefined && this.hasMoreToSend())
    return !this.hasUnsaved()
  }

  private async sendAll(): Promise<void> {
    do {
      await this.sendOnce()
      this.update()
      // What was typed a moment ago waits for its own pause.
    } while (
      this.failure === undefined &&
      this.timer === undefined &&
      this.hasMoreToSend()
    )
    if (this.failure === undefined && !this.hasMoreToSend()) {
      this.succeed()
    }
  }

  private async sendOnce(): Promise<void> {
    if (this.mustRead && this.entry) {
      await this.readAgain(this.entry)
      const isNotLive = this.failure !== undefined && this.failed === "publish"
      if ((this.failure !== undefined && !isNotLive) || !this.hasMoreToSend()) {
        return
      }
      if (isNotLive) {
        // There is a connection, so the changes do not have to wait.
        this.untold = this.failure
      }
      // What was found out is known before the save is answered.
      this.update()
    }
    if (!this.entry && this.create && !(await this.createEmpty(this.create))) {
      return
    }
    // One refused value stops all of them, so what is stored goes in its place.
    const refused = this.changedPaths().filter((path) => this.isRefused(path))
    const sent = withParts(this.content, partsOf(this.stored, refused))
    const result = await this.send(toDraft(sent), this.entry)
    this.failure = undefined
    this.failed = "save"
    if ("entry" in result) {
      this.accept(result.entry, sent)
      this.takeWarnings(result.warnings ?? [])
    } else if ("errors" in result) {
      this.refuse(result.errors, sent)
    } else {
      this.fail(result.failure, sent)
    }
  }

  /**
   * Tells whether there is an entry then with nothing in it, which can be saved to. One
   * that has something is someone else's, who began at the same time.
   */
  private async createEmpty(create: CreateEntry<Entry>): Promise<boolean> {
    const result = await create()
    this.failed = "save"
    if ("failure" in result) {
      // Nothing of the content was sent, so it can be tried again.
      this.failure = result.failure
      return false
    }
    this.failure = undefined
    this.entry = result.entry
    const { draft } = result.entry
    if (!this.isStoredAs(draft, this.stored)) {
      this.failure = {
        reason: "conflict",
        savedBy: draft.saved_by?.name ?? null,
      }
      return false
    }
    return true
  }

  private fail(failure: SaveFailure, sent: EditedContent): void {
    if (failure.reason === "no_answer" && failure.mayBeStored) {
      if (!this.entry) {
        this.failure = { reason: "maybe_created" }
        return
      }
      if (!isSame(this.unanswered.at(-1), sent)) {
        this.unanswered.push(sent)
      }
      this.mustRead = true
    } else if (failure.reason === "conflict" && this.unanswered.length > 0) {
      // It can be a save of our own that arrived late. What is read next tells.
      this.mustRead = true
      return
    }
    this.failure = failure
  }

  /**
   * Finds out whether the server has one of the saves without an answer, and
   * whether a publish without one has made the entry live, or a restore the draft
   * another one.
   */
  private async readAgain(entry: Entry): Promise<void> {
    if (this.lostRestore !== undefined) {
      await this.findRestored(entry, this.lostRestore)
      return
    }
    const result = await this.read(entry)
    const wasPublished = this.isPublishLost
    this.failed = wasPublished ? "maybe_publish" : "save"
    if ("failure" in result) {
      this.failure = result.failure
      if (wasPublished && result.failure.reason === "deleted") {
        this.forgetStored()
      }
      return
    }
    this.failure = undefined
    this.mustRead = false
    this.isPublishLost = false
    const { draft, status } = result.entry
    const isMoved = draft.revision !== entry.draft.revision
    const own = isMoved ? this.findOwn(result.entry) : undefined
    if (own) {
      this.accept(result.entry, own)
    } else if (isMoved) {
      this.failure = {
        reason: "conflict",
        savedBy: draft.saved_by?.name ?? null,
      }
      return
    }
    if (wasPublished && status === "published") {
      this.changes.forgetReplaces()
    }
    if (wasPublished && !isMoved && status === "published") {
      this.accept(result.entry, this.stored)
      this.isJustPublished = this.changedPaths().length === 0
    } else if (wasPublished) {
      this.failure = { reason: "no_answer", mayBeStored: false }
      this.failed = "publish"
    }
  }

  /**
   * What the screen had when it sent the draft that is stored now, or what its
   * changes are based on: when a save fails halfway, the server puts the draft
   * before it back, with a new revision. `undefined` for someone else's.
   */
  private findOwn({ draft }: Entry): EditedContent | undefined {
    return [...this.unanswered, this.stored].find((known) =>
      this.isStoredAs(draft, known)
    )
  }

  /** Whether the draft that is stored is what the server makes of the content. */
  private isStoredAs(draft: StoredDraft, content: EditedContent): boolean {
    return isSameDraft(
      this.withEveryField(toDraft(contentOf(draft))),
      this.withEveryField(toDraft(content))
    )
  }

  /**
   * A save tells of every address that is in use, so others are free by now. What
   * it says is newer: another page can have the address, or in other channels.
   */
  private takeWarnings(warnings: ContentError[]): void {
    this.warnings = warnings
    if (this.unpublished) {
      const { errors, content } = this.unpublished
      this.unpublished = {
        content,
        errors: errors.flatMap((error) =>
          error.code === "slug_in_use"
            ? warnings.filter(
                ({ code, path }) => code === error.code && path === error.path
              )
            : [error]
        ),
      }
    }
  }

  /** Takes over what is stored now, but not where the screen shows another. */
  private accept(entry: Entry, sent: EditedContent): void {
    const shown = this.content
    const kept = partsOf(shown, differingValues(shown, sent))
    this.unanswered = []
    this.warnings = []
    this.isJustPublished = false
    if (entry.status === "published") {
      this.unpublished = undefined
    }
    this.entry = entry
    this.stored = contentOf(entry.draft, sent)
    this.learnIds()
    const stored = new Map(this.stored.blocks.map((block) => [block.key, block]))
    this.content = withParts(
      {
        // Those that are on the screen now, in its order. This is where a new
        // one gets its id. One that was added meanwhile is not stored yet.
        ...withItemsOnScreen(this.stored, shown),
        blocks: shown.blocks.map((block) => {
          const now = stored.get(block.key)
          return now ? withItemsOnScreen(now, block) : block
        }),
      },
      kept
    )
  }

  private refuse(errors: ContentError[], sent: EditedContent): void {
    if (this.dropRefusedIds(errors, sent)) {
      return
    }
    const changed = differingValues(sent, this.stored)
    for (const error of errors) {
      const path = ownPath(error.path, sent)
      const translation = /^(.+)\.original$/.exec(path)?.[1]
      if (
        translation !== undefined &&
        changed.includes(translation) &&
        this.takeStoredOriginal(translation, sent)
      ) {
        continue
      }
      if (!changed.includes(path)) {
        // It cannot be left out, such as when the whole draft is too large.
        this.failure = { reason: "refused", error }
        this.failed = "save"
        return
      }
      this.refusals.set(path, { value: partOf(sent, path), error })
    }
  }

  /**
   * The server takes the id of what an undo brings back, unless it is of a form that
   * its definition had before, or another entry has it by now. Without one, it gets a
   * new one. `false` when no such id was refused, so that this comes to an end.
   */
  private dropRefusedIds(errors: ContentError[], sent: EditedContent): boolean {
    const stored = new Set(idsByKey(this.stored).map(([key]) => key))
    const old = idsByKey(sent)
      .map(([key]) => key)
      .filter((key) => !stored.has(key))
    // Chosen products have the same codes, but not such a path.
    const paths = errors.map(({ path }) => ownPath(path, sent))
    const refused = old.filter((key) =>
      paths.some((path) => path.endsWith(`.${key}.id`))
    )
    refused.forEach((key) => this.ids.delete(key))
    this.content = mapThings(this.content, (thing) =>
      refused.includes(thing.key) ? { ...thing, id: undefined } : thing
    )
    return refused.length > 0
  }

  /**
   * When a translation was typed beside an original that the server refuses,
   * nothing is wrong with the translation, so it is sent again beside the last
   * original that was stored. Only once: `false` when that is what was refused.
   */
  private takeStoredOriginal(path: string, sent: EditedContent): boolean {
    const refused = translationOf(sent, path)?.original
    const original = toText(partOf(this.stored, originalPath(path)))
    const text = translationOf(this.content, path)
    if (text && text.original === refused) {
      this.content = withParts(this.content, { [path]: { ...text, original } })
    }
    return refused !== original
  }

  private changedPaths(): string[] {
    return differingPaths(this.content, this.stored)
  }

  /** Whether it is the value that was refused, which would be refused again. */
  private isRefused(path: string): boolean {
    const refusal = this.refusals.get(path)
    return (
      refusal !== undefined && isSame(refusal.value, partOf(this.content, path))
    )
  }

  private hasMoreToSend(): boolean {
    return (
      this.mustRead || this.changedPaths().some((path) => !this.isRefused(path))
    )
  }

  private toState(): DraftState<Entry> {
    const refused = Object.fromEntries(
      [...this.refusals]
        .filter(([path]) => this.isRefused(path))
        .map(([path, { error }]) => [path, error])
    )
    const isChanged = this.changedPaths().length > 0
    const isUnderWay = this.running !== undefined || this.timer !== undefined
    const isBlocked =
      this.failure !== undefined && isChanged && (this.isBlocked || !isUnderWay)
    // After a publish that failed for good, all is saved but what is typed next.
    const failed = this.isStopped() && isChanged ? "save" : this.failed
    let progress: DraftState<Entry>["progress"] = "saved"
    if (this.task) {
      progress = this.task.progress
    } else if (
      this.failure !== undefined &&
      (failed === "save" || isBlocked)
    ) {
      progress = "failed"
    } else if (
      this.timer !== undefined ||
      // It can also be finding out whether the entry is live.
      (this.running && (isChanged || this.failure === undefined))
    ) {
      progress = "saving"
    } else if (Object.keys(refused).length > 0) {
      progress = "incomplete"
    } else if (this.isJustPublished) {
      progress = "live"
    }
    return {
      entry: this.entry,
      content: this.content,
      stored: this.stored,
      refused,
      warnings: this.warnings,
      unpublished: this.unpublished,
      progress,
      failure: this.failure,
      failed,
      isRestoring:
        this.task?.progress === "restoring" || this.lostRestore !== undefined,
      restored: this.restored,
      isBlocked,
      canUndo: this.changes.canUndo,
      canRedo: this.changes.canRedo,
    }
  }

  private update(): void {
    this.state = this.toState()
    for (const listener of this.listeners) {
      listener()
    }
  }
}

/** The server can write a time in another way. */
const isSameTime = (a: string | null, b: string | null): boolean =>
  a === null || b === null ? a === b : Date.parse(a) === Date.parse(b)

/** Whether the draft that was sent is scheduled, for the times that were sent. */
const isScheduledAs = (
  { scheduled }: StoredEntry,
  { draft }: StoredEntry,
  { starts_at, ends_at = null }: ScheduledTimes
): boolean =>
  scheduled?.revision === draft.revision &&
  isSameTime(scheduled.starts_at, starts_at) &&
  isSameTime(scheduled.ends_at, ends_at)

/**
 * A stored block, or the entry itself, with the items that are on the screen now, in
 * its order.
 */
function withItemsOnScreen<Owner extends ListOwner>(
  stored: Owner,
  shown: Owner
): Owner {
  return Object.entries(stored.fields)
    .filter(([list, value]) => isItems(value) && isItems(shown.fields[list]))
    .reduce((owner, [list]) => {
      const known = new Map(
        itemsOf(stored, list).map((item) => [item.key, item])
      )
      return withItems(
        owner,
        list,
        itemsOf(shown, list).map((item) => known.get(item.key) ?? item)
      )
    }, stored)
}

/**
 * Another version of a draft, in which the same blocks and items, by their ids, have
 * the keys that they have in `content`.
 */
export const contentBeside = (
  version: DraftContent,
  content: Pick<EditedContent, "fields" | "blocks">
): EditedContent =>
  contentOf(version, {
    fields: knownAs(version, content).fields,
    blocks: version.blocks.map((block) => {
      const known = content.blocks.find(({ id }) => id === block.id)
      return known && knownAs(block, known)
    }),
  })

/** What is known, with its items as those of the draft or its block are. */
const knownAs = <Owner extends ListOwner>(
  owner: Pick<DraftContent, "fields">,
  known: Owner
): Owner =>
  listsIn(owner).reduce(
    (result, [list, items]) =>
      withItems(
        result,
        list,
        items.map(
          (item) =>
            itemsOf(known, list).find(({ id }) => id === item.id) ??
            withNewKey(item)
        )
      ),
    known
  )

/**
 * Without what the server adds to a draft, which a save does not send. The server
 * keeps the blocks and items in the order they were sent in, so each finds its key
 * again at its place in `known`.
 */
function contentOf(
  draft: DraftContent,
  known: ListOwner & { blocks: (EditedBlock | undefined)[] } = {
    fields: {},
    blocks: [],
  }
): EditedContent {
  const { title, slug, sales_channel_ids, fields, translations, blocks } = draft
  return {
    title,
    slug,
    sales_channel_ids,
    fields: withItemKeys(fields, known),
    translations,
    blocks: blocks.map((block, index) => withKey(block, known.blocks[index])),
  }
}

const toDraft = (content: EditedContent): DraftContent => ({
  ...withoutItemKeys(content),
  blocks: content.blocks.map(withoutKeys),
})
