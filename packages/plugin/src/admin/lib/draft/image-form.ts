import { cleanName } from "../../../images/name"

/** The texts of an image that an editor can change, as they are stored. */
export type ImageTexts = {
  name: string
  /** In the original language, and `""` without one. */
  alt: string
  /** The alt text in each language of the store. `""` where there is none. */
  translations: Record<string, string>
}

/** What to change of an image. The server leaves the rest as it is. */
export type ImageChanges = Partial<ImageTexts>

/** What is typed in one language. A field that nobody touched is missing. */
export type TypedTexts = { name?: string; alt?: string }

/** Only what differs from what is stored. `locale` is missing for the original. */
export function changesOf(
  image: ImageTexts,
  { name, alt }: TypedTexts,
  locale: string | undefined
): ImageChanges {
  if (locale !== undefined) {
    return alt === undefined || alt === (image.translations[locale] ?? "")
      ? {}
      : { translations: { [locale]: alt } }
  }
  return {
    ...(name !== undefined && name !== image.name && { name }),
    ...(alt !== undefined && alt !== image.alt && { alt }),
  }
}

/** Whether the image has these texts, in the form in which the server stores them. */
export function hasChanges(
  image: ImageTexts,
  { name, alt, translations = {} }: ImageChanges
): boolean {
  const stored = (text: string) => (text.trim() === "" ? "" : text)
  return (
    (name === undefined || image.name === cleanName(name)) &&
    (alt === undefined || image.alt === stored(alt)) &&
    Object.entries(translations).every(
      ([locale, text]) => (image.translations[locale] ?? "") === stored(text)
    )
  )
}

const STEP = 1024

/** The size of a file, in the unit in which it is easiest to read. */
export function fileSize(bytes: number): {
  value: number
  unit: "bytes" | "kb" | "mb"
} {
  if (bytes < STEP) {
    return { value: bytes, unit: "bytes" }
  }
  const kb = Math.round(bytes / STEP)
  return kb < STEP
    ? { value: kb, unit: "kb" }
    : { value: Math.round((bytes / STEP ** 2) * 10) / 10, unit: "mb" }
}
