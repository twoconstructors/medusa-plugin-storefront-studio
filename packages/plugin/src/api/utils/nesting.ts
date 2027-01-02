import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

/**
 * Far deeper than content goes, whose rich text is one text. From about 4000 levels,
 * Medusa runs out of stack where it checks a body and where a workflow takes it.
 */
const MAX_LEVELS = 32

/** Refuses a body that is nested too deeply, before anything walks through it. */
export function shallowBody(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
): void {
  if (isNestedTooDeeply(req.body)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The body is nested too deeply."
    )
  }
  next()
}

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
