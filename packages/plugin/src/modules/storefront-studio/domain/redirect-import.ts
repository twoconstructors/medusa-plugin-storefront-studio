import type { RedirectError } from "./errors"
import {
  addressSlotOf,
  wholeAddress,
  Ways,
  type NewRedirect,
  type Site,
  type StoredRedirect,
} from "./redirects"

/** The most lines that one file can have. */
export const MAX_IMPORT_LINES = 10_000

/** A redirect of a file, checked by itself. */
export type ImportedRedirect = NewRedirect & { line: number }

/** A line that is not imported, and why. */
export type LeftOut = {
  line: number
  /** The old address, as the file has it when it cannot be one. */
  path: string
  code:
    | Exclude<RedirectError["code"], "address_in_use">
    /** Several sales channels have the name. */
    | "ambiguous_channel"
    | "leads_to_itself"
    /** A line before it has the same address and channel. */
    | "repeated"
  /** The line that it does not go together with, when that is in the file too. */
  with_line: number | null
}

/** What an import does, or did. */
export type ImportSummary = {
  created: number
  updated: number
  /** Redirects that are there already as the file has them. */
  unchanged: number
  left_out: LeftOut[]
}

export type ImportPlan = {
  created: StoredRedirect[]
  /** With the ids of those that they take the place of. */
  updated: StoredRedirect[]
  unchanged: number
  leftOut: LeftOut[]
}

/**
 * What to do with the redirects of a file, in the order of its lines. One that does not
 * go together with those before it, or with those that are there, is left out.
 */
export function planImport(
  redirects: ImportedRedirect[],
  before: StoredRedirect[],
  sites: Site[],
  newId: () => string
): ImportPlan {
  const ways = new Ways(before, sites)
  const stored = new Map(before.map((row) => [addressSlotOf(row), row]))
  /** By the slot and by the id, the line that has it. */
  const lines = new Map<string, number>()
  const plan: ImportPlan = {
    created: [],
    updated: [],
    unchanged: 0,
    leftOut: [],
  }

  let waiting = redirects.flatMap(({ line, ...redirect }) => {
    const slot = addressSlotOf(redirect)
    const first = lines.get(slot)
    if (first !== undefined) {
      plan.leftOut.push({
        line,
        path: wholeAddress(redirect),
        code: "repeated",
        with_line: first,
      })
      return []
    }
    lines.set(slot, line)
    const previous = stored.get(slot)
    const row: StoredRedirect = { id: previous?.id ?? newId(), ...redirect }
    lines.set(row.id, line)
    if (previous && hasSameTarget(previous, row)) {
      plan.unchanged++
      return []
    }
    return [{ line, row, previous }]
  })

  // Again as long as it helps: a line can change what made a circle with one before it.
  for (;;) {
    const refused: typeof waiting = []
    const circles: LeftOut[] = []
    for (const one of waiting) {
      const { line, row, previous } = one
      ways.put(row)
      const circle = ways.circleFrom(row)
      if (!circle) {
        ;(previous ? plan.updated : plan.created).push(row)
        continue
      }
      previous ? ways.put(previous) : ways.remove(row)
      refused.push(one)
      circles.push({
        line,
        path: wholeAddress(row),
        code: circle.length === 1 ? "leads_to_itself" : "circle",
        with_line:
          circle.slice(1).flatMap(({ id }) => lines.get(id) ?? [])[0] ?? null,
      })
    }
    if (refused.length === 0 || refused.length === waiting.length) {
      plan.leftOut.push(...circles)
      return plan
    }
    waiting = refused
  }
}

const hasSameTarget = (a: StoredRedirect, b: StoredRedirect): boolean =>
  a.url === b.url &&
  a.reference === b.reference &&
  a.reference_id === b.reference_id

/** With the lines that were left out before, in the order of the file. */
export const summaryOf = (
  { created, updated, unchanged, leftOut }: ImportPlan,
  others: LeftOut[]
): ImportSummary => ({
  created: created.length,
  updated: updated.length,
  unchanged,
  left_out: [...others, ...leftOut].sort((a, b) => a.line - b.line),
})
