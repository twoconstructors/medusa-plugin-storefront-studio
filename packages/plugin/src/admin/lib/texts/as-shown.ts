/** A text as the browser shows it, which is also how someone can type it. */
export const asShown = (text: string) =>
  text.normalize("NFC").replace(/\s+/g, " ").trim()
