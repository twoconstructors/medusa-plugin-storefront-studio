import type { EditedItem } from "./blocks"

/**
 * A menu as a tree. It is stored as a list in reading order, in which each item says how
 * deep it is, and is below the nearest one before it that is less deep. So an item is
 * always changed together with all that is below it.
 */
export type Row = {
  item: EditedItem
  /** 0 for the first level. */
  depth: number
}

export const MAX_LEVELS = 3

/** Where a branch can go: among the rows that are not its own. */
export type TreePlace = {
  /** Of the row that it is put before. */
  index: number
  depth: number
}

/** Each with its depth as it is shown, which is never two more than that above it. */
export function rowsOf(items: EditedItem[], depthField: string): Row[] {
  const rows: Row[] = []
  for (const item of items) {
    const most = Math.min((rows.at(-1)?.depth ?? -1) + 1, MAX_LEVELS - 1)
    const depth = Number(item.fields[depthField])
    rows.push({ item, depth: Math.max(0, Math.min(depth || 0, most)) })
  }
  return rows
}

export type Branch = {
  /** The item and all that is below it. */
  own: Row[]
  /** All others. */
  rest: Row[]
  /** Where it is now. */
  place: TreePlace
}

export function branchAt(rows: Row[], key: string): Branch | undefined {
  const index = rows.findIndex(({ item }) => item.key === key)
  const row = rows[index]
  if (!row) {
    return undefined
  }
  const { depth } = row
  const end = rows.findIndex((row, at) => at > index && row.depth <= depth)
  const own = rows.slice(index, end < 0 ? undefined : end)
  return {
    own,
    rest: rows.filter((row) => !own.includes(row)),
    place: { index, depth },
  }
}

/** The key of the item that each one is below, from the nearest to the first level. */
export function aboveOf(rows: Row[], key: string): string[] {
  const above: string[] = []
  const index = rows.findIndex(({ item }) => item.key === key)
  let depth = rows[index]?.depth ?? 0
  for (const row of rows.slice(0, Math.max(0, index)).reverse()) {
    if (row.depth < depth) {
      depth = row.depth
      above.push(row.item.key)
    }
  }
  return above
}

/** How many levels it has below its first one. */
const heightOf = ({ own }: Branch) =>
  Math.max(...own.map(({ depth }) => depth)) - (own[0]?.depth ?? 0)

/**
 * How deep the branch can be before the row with the index. It never gets the items that
 * follow there below it. `undefined` where it does not fit.
 */
function depthsAt(
  branch: Branch,
  index: number
): { least: number; most: number } | undefined {
  const { rest } = branch
  const least = rest[index]?.depth ?? 0
  const before = rest[index - 1]
  const most = Math.min(
    before ? before.depth + 1 : 0,
    MAX_LEVELS - 1 - heightOf(branch)
  )
  return least <= most ? { least, most } : undefined
}

/** The nearest place that there is, on the way back to where the branch is. */
export function nearestPlace(branch: Branch, wanted: TreePlace): TreePlace {
  const { rest, place } = branch
  let index = Math.max(0, Math.min(wanted.index, rest.length))
  for (;;) {
    const depths = depthsAt(branch, index)
    if (depths) {
      const { least, most } = depths
      return { index, depth: Math.max(least, Math.min(wanted.depth, most)) }
    }
    // Where it is, it fits.
    index += Math.sign(place.index - index)
  }
}

/** The next place up or down in which the branch fits, as deep as is wanted if it can be. */
export function nextPlace(
  branch: Branch,
  from: number,
  by: -1 | 1,
  depth: number
): TreePlace | undefined {
  for (
    let index = from + by;
    index >= 0 && index <= branch.rest.length;
    index += by
  ) {
    if (depthsAt(branch, index)) {
      return nearestPlace(branch, { index, depth })
    }
  }
  return undefined
}

export type TreeMove = "up" | "down" | "in" | "out"

/** Why an item cannot be moved that way. */
export type NoMove = "isFirst" | "isLast" | "nothingAbove" | "isDeep" | "isOut"

/** Where an item goes in one step: past its neighbour, below it, or beside its parent. */
export function stepOf(branch: Branch, move: TreeMove): TreePlace | NoMove {
  const { rest, place } = branch
  const { index, depth } = place
  /** The nearest one before it on its level, with the same one above. */
  const previous = () => {
    for (const [at, row] of [...rest.slice(0, index).entries()].reverse()) {
      if (row.depth <= depth) {
        return row.depth === depth ? at : undefined
      }
    }
    return undefined
  }
  /** Behind all that is deeper. */
  const endFrom = (start: number, least: number) => {
    const end = rest.findIndex((row, at) => at >= start && row.depth < least)
    return end < 0 ? rest.length : end
  }
  switch (move) {
    case "up": {
      const at = previous()
      return at === undefined ? "isFirst" : { index: at, depth }
    }
    case "down":
      return rest[index]?.depth === depth
        ? { index: endFrom(index + 1, depth + 1), depth }
        : "isLast"
    case "in":
      if (previous() === undefined) {
        return "nothingAbove"
      }
      return depth + 1 + heightOf(branch) < MAX_LEVELS
        ? { index, depth: depth + 1 }
        : "isDeep"
    case "out":
      return depth === 0
        ? "isOut"
        : { index: endFrom(index, depth), depth: depth - 1 }
  }
}

export const isSamePlace = (one: TreePlace, other: TreePlace): boolean =>
  one.index === other.index && one.depth === other.depth

/** The rows with the branch in another place. */
export function rowsWith(
  { own, rest, place }: Branch,
  { index, depth }: TreePlace
): Row[] {
  const by = depth - place.depth
  return [
    ...rest.slice(0, index),
    ...own.map((row) => ({ ...row, depth: row.depth + by })),
    ...rest.slice(index),
  ]
}

/** As they are stored. */
export const itemsWith = (rows: Row[], depthField: string): EditedItem[] =>
  rows.map(({ item, depth }) =>
    item.fields[depthField] === depth
      ? item
      : { ...item, fields: { ...item.fields, [depthField]: depth } }
  )

/** Which one it is among those with the same one above, for a screen reader. */
export function positionOf(
  rows: Row[],
  key: string
): { position: number; count: number; parent: string | undefined } {
  const [parent] = aboveOf(rows, key)
  const depth = rows.find(({ item }) => item.key === key)?.depth
  const siblings = rows.filter(
    ({ item, depth: its }) =>
      its === depth && aboveOf(rows, item.key)[0] === parent
  )
  return {
    position: siblings.findIndex(({ item }) => item.key === key) + 1,
    count: siblings.length,
    parent,
  }
}
