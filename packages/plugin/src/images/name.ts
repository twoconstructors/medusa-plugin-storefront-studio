import { imageExtensions, type ImageType } from "./formats"

/** In characters. */
export const MAX_IMAGE_NAME = 255

/** A name as it is stored, without characters that nobody can see or store. */
export function cleanName(name: string): string {
  return (
    name
      .replace(/[\p{Cc}\p{Cs}]+/gu, " ")
      .trim()
      // A Mac sends "é" as two characters, which a search for "é" would not find.
      .normalize("NFC")
  )
}

/**
 * What the library calls an uploaded file: the name that was sent, without a
 * path. It says nothing about what the file is, so a wrong extension stays.
 */
export function uploadedName(name: string, type: ImageType): string {
  const file = cleanName(name.split(/[\\/]/).at(-1) ?? "")
  return (
    [...file].slice(0, MAX_IMAGE_NAME).join("").trim() ||
    `image.${imageExtensions[type]}`
  )
}
