import type { StoredContent } from "./content"
import { textsOfKind, type PlacedText } from "./texts-of-kind"

/** A place in content that names an image. There may be no such image. */
export type ImageReference = Omit<PlacedText, "value"> & { id: string }

/** Every place in the content of a type that names an image. */
export const imageReferences = (
  type: string,
  content: StoredContent
): ImageReference[] =>
  textsOfKind("image", type, content).map(({ value, ...place }) => ({
    id: value,
    ...place,
  }))
