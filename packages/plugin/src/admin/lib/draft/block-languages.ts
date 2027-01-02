import type { DraftBlock } from "../../../definitions"
import { ORIGINAL } from "../../../definitions/locales"
import { isShownIn } from "./places"

type Locales = DraftBlock["locales"]

/**
 * Where visitors see a block now: `ORIGINAL`, and those of the store's languages,
 * which `codes` has. Not one that the store has removed.
 */
export const shownLocales = (locales: Locales, codes: string[]): string[] =>
  [ORIGINAL, ...codes].filter((code) => isShownIn({ locales }, code))

/** What is chosen, but not among what can be chosen now. */
export const otherLocales = (locales: Locales, codes: string[]): string[] =>
  (locales ?? []).filter((code) => code !== ORIGINAL && !codes.includes(code))

/**
 * The languages of a block with one switched on or off. All that can be chosen are
 * `null`, so that a language which the store adds later shows the block too. Until
 * then, one that the store has removed stays, and is there again when it comes back.
 */
export function withLocale(
  locales: Locales,
  codes: string[],
  code: string,
  isShown: boolean
): Locales {
  const shown = shownLocales(locales, codes)
  const chosen = [ORIGINAL, ...codes].filter((other) =>
    other === code ? isShown : shown.includes(other)
  )
  return chosen.length > codes.length
    ? null
    : [...chosen, ...otherLocales(locales, codes)]
}
