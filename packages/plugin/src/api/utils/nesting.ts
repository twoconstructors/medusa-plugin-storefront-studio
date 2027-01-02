/**
 * Far deeper than content goes, whose rich text is one text. Medusa walks through a
 * workflow's input with recursion, and runs out of stack from about 4000 levels.
 */
const MAX_LEVELS = 32

/**
 * Whether lists and objects are in each other more than 32 levels deep. Goes through
 * them level by level, without recursion, so that no body is too deep for it.
 */
export function isNestedTooDeeply(body: unknown): boolean {
  let level = [body].filter(isNested)
  for (let depth = 0; depth < MAX_LEVELS; depth++) {
    level = level.flatMap((value) => Object.values(value).filter(isNested))
  }
  return level.length > 0
}

const isNested = (value: unknown): value is object =>
  typeof value === "object" && value !== null
