import { CSS_FUNCTIONS, CSS_RULES } from "./svg-allowed"

/** `(#name)`, with or without quotes: an address inside the file. */
const OWN_ADDRESS = /\(\s*(["']?)#[^\s"'()]*\1\s*\)/y

/** Every character that can be part of a name in CSS. */
const NAME_CHARACTER = /[\w-]|[^\0-\x7f]/

/**
 * Tells what a stylesheet or a value has that could load something from outside
 * the file, or `null`. Every bracket and every "@" counts, also one in a comment
 * or a string, so that nothing can hide behind a different reading of those.
 */
export function findUnsafeCss(css: string): string | null {
  // An escape can spell a name that is not found below.
  if (css.includes("\\")) {
    return "\\"
  }
  for (const [rule, name = ""] of css.matchAll(/@([\w-]*)/g)) {
    if (!CSS_RULES.has(name.toLowerCase())) {
      return rule
    }
  }
  for (let at = css.indexOf("("); at !== -1; at = css.indexOf("(", at + 1)) {
    let start = at
    while (start > 0 && NAME_CHARACTER.test(css.charAt(start - 1))) {
      start -= 1
    }
    // `@media(` is a rule, which was checked above, and not a function.
    if (css[start - 1] === "@") {
      continue
    }
    const name = css.slice(start, at).toLowerCase()
    if (name !== "" && !CSS_FUNCTIONS.has(name)) {
      return `${name}()`
    }
    OWN_ADDRESS.lastIndex = at
    if (name === "url" && !OWN_ADDRESS.test(css)) {
      return "url()"
    }
  }
  return null
}
