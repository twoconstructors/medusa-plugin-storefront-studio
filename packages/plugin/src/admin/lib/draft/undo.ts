import { isRecord } from "../../../definitions/is-record"
import { withoutReplaces } from "../../../definitions/replaces"
import type { EditedItem } from "./blocks"
import {
  differingPaths,
  partOf,
  withParts,
  type EditedContent,
} from "./draft-parts"
import { isSame } from "./is-same"

/** How long a pause in typing makes what follows another change, in milliseconds. */
export const UNDO_PAUSE = 1_000

type Step = {
  /** Where it happened, as `DraftStore` is told. */
  path: string
  /** Of all that it changed, as `differingPaths` has them. */
  paths: string[]
  /** All of the draft, of which only what is at the paths counts. */
  before: EditedContent
  after: EditedContent
}

/**
 * The changes of a draft since it was opened, to undo them from the last one on and
 * to redo them. It knows only what each one changed, so what else the draft got
 * meanwhile stays, such as what the server made of a value.
 */
export class UndoList {
  private steps: Step[] = []
  /** Those that were undone, the last one of them at the end. */
  private undone: Step[] = []
  /** The field that was typed in last. Without a step, that is not to be undone. */
  private typing: { path: string; until: number; step?: Step } | undefined

  get canUndo(): boolean {
    return this.steps.length > 0
  }

  get canRedo(): boolean {
    return this.undone.length > 0
  }

  /**
   * Adds a change. What is typed in one field without a long pause is one, and it is
   * none when all of it was taken back.
   */
  add(
    path: string,
    before: EditedContent,
    after: EditedContent,
    isTyped = false
  ): void {
    const paths = differingPaths(after, before)
    if (paths.length === 0) {
      return
    }
    this.undone = []
    let step: Step = { path, paths, before, after }
    if (isTyped && this.isGoingOn(path)) {
      const last = this.typing?.step
      if (!last) {
        this.typing = { path, until: Date.now() + UNDO_PAUSE }
        return
      }
      this.steps.pop()
      step = {
        ...step,
        before: last.before,
        paths: [...new Set([...last.paths, ...step.paths])],
      }
    }
    this.typing = undefined
    if (!isNothing(step)) {
      this.steps.push(step)
      if (isTyped) {
        this.typing = { path, until: Date.now() + UNDO_PAUSE, step }
      }
    }
  }

  /**
   * Starts again after a change that cannot be undone. What is typed on in the same
   * field belongs to that change.
   */
  startAgain(typedAt?: string): void {
    this.steps = []
    this.undone = []
    this.typing =
      typedAt === undefined
        ? undefined
        : { path: typedAt, until: Date.now() + UNDO_PAUSE }
  }

  /** The content without the last change, and where that was. */
  undo(
    content: EditedContent
  ): { path: string; content: EditedContent } | undefined {
    return this.move(this.steps, this.undone, "before", content)
  }

  redo(
    content: EditedContent
  ): { path: string; content: EditedContent } | undefined {
    return this.move(this.undone, this.steps, "after", content)
  }

  private move(
    from: Step[],
    to: Step[],
    side: "before" | "after",
    content: EditedContent
  ) {
    this.typing = undefined
    const step = from.pop()
    if (!step) {
      return undefined
    }
    to.push(step)
    return {
      path: step.path,
      content: withPartsOf(content, step[side], step.paths),
    }
  }

  /** A publish has used up every `replaces`, so none comes back. */
  forgetReplaces(): void {
    this.typing = undefined
    const without = (steps: Step[]) =>
      steps
        .map((step) => ({
          ...step,
          before: withoutReplaces(step.before),
          after: withoutReplaces(step.after),
        }))
        // Such as one that only kept a text over the one in Medusa.
        .filter((step) => !isNothing(step))
    this.steps = without(this.steps)
    this.undone = without(this.undone)
  }

  private isGoingOn(path: string): boolean {
    return this.typing?.path === path && Date.now() < this.typing.until
  }
}

/** The path of the order of the blocks, and of which there are. */
const BLOCKS = "blocks"

/** Whether both have the same where it counts. The rest can be the server's. */
const isNothing = ({ paths, before, after }: Step): boolean =>
  paths.every((path) => isSame(shapeAt(before, path), shapeAt(after, path)))

/** Of blocks and items only which there are: what is in them has its own paths. */
function shapeAt(content: EditedContent, path: string): unknown {
  const value = path === BLOCKS ? content.blocks : partOf(content, path)
  return isThings(value) ? value.map(({ key }) => key) : value
}

const isThings = (value: unknown): value is EditedItem[] =>
  Array.isArray(value) && value.every(isRecord)

/** The content with what the other one has at the paths. */
function withPartsOf(
  content: EditedContent,
  other: EditedContent,
  paths: string[]
): EditedContent {
  // The blocks first, so that those that come back have their values too.
  const start = paths.includes(BLOCKS)
    ? { ...content, blocks: inPlaceOf(content.blocks, other.blocks) }
    : content
  return paths
    .filter((path) => path !== BLOCKS)
    .reduce((result, path) => {
      const value = partOf(other, path)
      const now = partOf(result, path)
      return withParts(result, {
        [path]: isThings(value)
          ? inPlaceOf<EditedItem>(isThings(now) ? now : [], value)
          : value,
      })
    }, start)
}

/**
 * The blocks or items that `others` are, in their order. One that is there now stays
 * as it is: it can have its id since.
 */
function inPlaceOf<Thing extends { key: string }>(
  things: Thing[],
  others: Thing[]
): Thing[] {
  const known = new Map(things.map((thing) => [thing.key, thing]))
  return others.map((other) => known.get(other.key) ?? other)
}

/** What a key does in the editor, in place of the browser's own undo and redo. */
export function undoKeyOf({
  key,
  code,
  ctrlKey,
  metaKey,
  shiftKey,
  altKey,
  isComposing,
}: Pick<
  KeyboardEvent,
  | "key"
  | "code"
  | "ctrlKey"
  | "metaKey"
  | "shiftKey"
  | "altKey"
  | "isComposing"
>): "undo" | "redo" | undefined {
  if (altKey || isComposing || ctrlKey === metaKey) {
    return undefined
  }
  // A keyboard with other letters, such as Greek ones, has the key at its place.
  const letter = /^[a-z]$/i.test(key)
    ? key.toLowerCase()
    : /^Key([A-Z])$/.exec(code)?.[1]?.toLowerCase()
  if (letter === "z") {
    return shiftKey ? "redo" : "undo"
  }
  return letter === "y" && ctrlKey && !shiftKey ? "redo" : undefined
}
