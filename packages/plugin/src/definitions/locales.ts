/** Stands for the original language in the list of a block's languages. */
export const ORIGINAL = "original"

/** The code is repeated in the path of each error. Real ones are far shorter. */
const MAX_LOCALE_LENGTH = 35

const LOCALE = /^[a-z]{2,8}(-[a-z0-9]{1,8})*$/i

/** Whether a text has the form of a language code, such as `lv` or `zh-Hans-CN`. */
export function isLocaleCode(text: string): boolean {
  return (
    text.length <= MAX_LOCALE_LENGTH &&
    LOCALE.test(text) &&
    text.toLowerCase() !== ORIGINAL
  )
}
