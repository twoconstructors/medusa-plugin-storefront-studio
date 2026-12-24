import type { ContentError, DraftContent, FieldValue } from "../../definitions"
import { withKey, type EditedBlock } from "./blocks"

/** How long a pause in typing starts a save, in milliseconds. */
export const SAVE_DELAY = 500

/** A draft that the server has. A save is based on its revision. */
export type StoredDraft = DraftContent & { revision: number }

/**
 * Creates the entry, or saves the one that is given. Gives errors when the
 * server refused the content, which then changed nothing.
 */
export type SendDraft<Entry> = (
  content: DraftContent,
  entry: Entry | undefined
) => Promise<{ entry: Entry } | { errors: ContentError[] }>

/** A draft on the screen, where a block has a key also before it has an id. */
export type EditedContent = Omit<DraftContent, "blocks"> & {
  blocks: EditedBlock[]
}

/**
 * What can be changed, by the path that the server's errors have: `title`,
 * `slug`, `sales_channel_ids` and `fields.<name>`. A block's field has the one
 * that `blockFieldPath` gives, with the block's key and not its id.
 */
export type DraftParts = Record<string, FieldValue | string[] | null>

export type DraftState<Entry> = {
  /** As the server last answered. Missing until it is stored. */
  entry: Entry | undefined
  /** What the screen shows, also what is not saved yet. */
  content: EditedContent
  /** By path, why the server refused what the screen shows there. */
  refused: Record<string, ContentError>
  /** `incomplete` when all is saved but the refused values. */
  progress: "saved" | "saving" | "incomplete" | "failed"
  /** Why the last save failed. */
  failure: unknown
}

/**
 * Holds a draft while it is edited, and saves it by itself: one save at a time,
 * a short while after the last change, and only when something differs. A value
 * that the server refuses stays on the screen, and the rest is saved without it.
 */
export class DraftStore<Entry extends { draft: StoredDraft }> {
  private entry: Entry | undefined
  private stored: EditedContent
  private content: EditedContent
  private readonly send: SendDraft<Entry>

  private readonly refusals = new Map<
    string,
    { value: unknown; error: ContentError }
  >()
  private failure: unknown
  /** Until the pause in typing is long enough. */
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | undefined

  private state: DraftState<Entry>
  private readonly listeners = new Set<() => void>()

  constructor(options: {
    entry: Entry | undefined
    /** What a new entry starts from. */
    empty: DraftContent
    send: SendDraft<Entry>
  }) {
    this.entry = options.entry
    this.stored = contentOf(options.entry?.draft ?? options.empty)
    this.content = this.stored
    this.send = options.send
    this.state = this.toState()
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getState = (): DraftState<Entry> => this.state

  /** Changes what the screen shows, and saves it after a pause. */
  change(parts: DraftParts): void {
    this.show(withParts(this.content, parts))
  }

  /** Adds, moves or removes blocks, and saves that after a pause. */
  changeBlocks(update: (blocks: EditedBlock[]) => EditedBlock[]): void {
    this.show({ ...this.content, blocks: update(this.content.blocks) })
  }

  private show(content: EditedContent): void {
    this.content = content
    this.failure = undefined
    clearTimeout(this.timer)
    this.timer = this.hasMoreToSend()
      ? setTimeout(() => void this.save(), SAVE_DELAY)
      : undefined
    this.update()
  }

  /**
   * Whether the server may have something else than the screen. That is so during
   * every save: a change that was undone meanwhile is still on its way.
   */
  isUnsaved(): boolean {
    return this.running !== undefined || this.changedPaths().length > 0
  }

  /** Saves at once, or after the save that is running. */
  async save(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.running && this.hasMoreToSend()) {
      this.failure = undefined
      this.running = this.sendAll().finally(() => {
        this.running = undefined
        this.update()
      })
    }
    this.update()
    await this.running
  }

  /** Saves also what is typed meanwhile, and tells whether all of it is saved. */
  async finish(): Promise<boolean> {
    do {
      await this.save()
    } while (this.failure === undefined && this.hasMoreToSend())
    return !this.isUnsaved()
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
  }

  private async sendOnce(): Promise<void> {
    // One refused value stops all of them, so what is stored goes in its place.
    const refused = this.changedPaths().filter((path) => this.isRefused(path))
    const sent = withParts(this.content, partsOf(this.stored, refused))
    try {
      const result = await this.send(toDraft(sent), this.entry)
      if ("errors" in result) {
        this.refuse(result.errors, sent)
      } else {
        this.accept(result.entry, sent)
      }
    } catch (error) {
      this.failure = error
    }
  }

  /** Takes over what is stored now, but not where the screen shows another. */
  private accept(entry: Entry, sent: EditedContent): void {
    const { blocks } = this.content
    const kept = partsOf(this.content, differingValues(this.content, sent))
    this.entry = entry
    this.stored = contentOf(entry.draft, sent.blocks)
    const stored = new Map(this.stored.blocks.map((block) => [block.key, block]))
    this.content = withParts(
      {
        ...this.stored,
        // Those that are on the screen now, in its order. This is where a new
        // one gets its id. One that was added meanwhile is not stored yet.
        blocks: blocks.map((block) => stored.get(block.key) ?? block),
      },
      kept
    )
  }

  private refuse(errors: ContentError[], sent: EditedContent): void {
    const changed = differingValues(sent, this.stored)
    for (const error of errors) {
      const path = ownPath(error.path, sent.blocks)
      if (!changed.includes(path)) {
        // It cannot be left out, such as when the whole draft is too large.
        this.failure = error
        return
      }
      this.refusals.set(path, { value: partOf(sent, path), error })
    }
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
    return this.changedPaths().some((path) => !this.isRefused(path))
  }

  private toState(): DraftState<Entry> {
    const refused = Object.fromEntries(
      [...this.refusals]
        .filter(([path]) => this.isRefused(path))
        .map(([path, { error }]) => [path, error])
    )
    let progress: DraftState<Entry>["progress"] = "saved"
    if (this.running || this.timer !== undefined) {
      progress = "saving"
    } else if (this.failure !== undefined) {
      progress = "failed"
    } else if (Object.keys(refused).length > 0) {
      progress = "incomplete"
    }
    return {
      entry: this.entry,
      content: this.content,
      refused,
      progress,
      failure: this.failure,
    }
  }

  private update(): void {
    this.state = this.toState()
    for (const listener of this.listeners) {
      listener()
    }
  }
}

/**
 * Without what the server adds to a draft, which a save does not send. The server
 * keeps the blocks in the order they were `sent` in, so each finds its key again.
 */
function contentOf(
  draft: DraftContent,
  sent: EditedBlock[] = []
): EditedContent {
  const { title, slug, sales_channel_ids, fields, translations, blocks } = draft
  return {
    title,
    slug,
    sales_channel_ids,
    fields,
    translations,
    blocks: blocks.map((block, index) => withKey(block, sent[index]?.key)),
  }
}

const toDraft = (content: EditedContent): DraftContent => ({
  ...content,
  blocks: content.blocks.map(({ key: _key, ...block }) => block),
})

const FIELD = "fields."
/** The path of the order of the blocks, and of which there are. */
const BLOCKS = "blocks"

export const blockFieldPath = (key: string, name: string) =>
  `${BLOCKS}.${key}.${FIELD}${name}`

/** The key and the field's name in a path of `blockFieldPath`. */
function inBlock(path: string): { key: string; name: string } | undefined {
  const match = /^blocks\.(\w+)\.fields\.(.+)$/.exec(path)
  return match ? { key: match[1], name: match[2] } : undefined
}

/**
 * The server names a block by its id, or by its position when it has none. A path
 * that is not one of a block's field stays as it is.
 */
function ownPath(path: string, sent: EditedBlock[]): string {
  for (const [index, { id, key }] of sent.entries()) {
    const start = `${BLOCKS}.${id ?? index}.${FIELD}`
    if (path.startsWith(start)) {
      return blockFieldPath(key, path.slice(start.length))
    }
  }
  return path
}

function partOf(content: EditedContent, path: string): DraftParts[string] {
  // A field is missing when it is newer than the draft, or its block is.
  const place = inBlock(path)
  if (place) {
    const block = content.blocks.find(({ key }) => key === place.key)
    return block?.fields[place.name] ?? null
  }
  return path.startsWith(FIELD)
    ? (content.fields[path.slice(FIELD.length)] ?? null)
    : content[path as "title" | "slug" | "sales_channel_ids"]
}

const partsOf = (content: EditedContent, paths: string[]): DraftParts =>
  Object.fromEntries(paths.map((path) => [path, partOf(content, path)]))

function withParts(content: EditedContent, parts: DraftParts): EditedContent {
  const own: DraftParts = {}
  const fields: DraftParts = {}
  const inBlocks = new Map<string, DraftParts>()
  for (const [path, value] of Object.entries(parts)) {
    const place = inBlock(path)
    if (place) {
      inBlocks.set(place.key, {
        ...inBlocks.get(place.key),
        [place.name]: value,
      })
    } else if (path.startsWith(FIELD)) {
      fields[path.slice(FIELD.length)] = value
    } else {
      own[path] = value
    }
  }
  return {
    ...content,
    ...own,
    fields: { ...content.fields, ...fields },
    blocks: content.blocks.map((block) => {
      const changed = inBlocks.get(block.key)
      return changed
        ? { ...block, fields: { ...block.fields, ...changed } }
        : block
    }),
  } as EditedContent
}

/** Where `content` has another value. It has every field that `other` has. */
const differingValues = (
  content: EditedContent,
  other: EditedContent
): string[] =>
  [
    "title",
    "slug",
    "sales_channel_ids",
    ...Object.keys(content.fields).map((name) => FIELD + name),
    ...content.blocks.flatMap(({ key, fields }) =>
      Object.keys(fields).map((name) => blockFieldPath(key, name))
    ),
  ].filter((path) => !isSame(partOf(content, path), partOf(other, path)))

const keysOf = ({ blocks }: EditedContent) => blocks.map(({ key }) => key)

/** Also whether a block was added, moved or removed. */
const differingPaths = (
  content: EditedContent,
  other: EditedContent
): string[] => [
  ...differingValues(content, other),
  ...(isSame(keysOf(content), keysOf(other)) ? [] : [BLOCKS]),
]

const isSame = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other)
