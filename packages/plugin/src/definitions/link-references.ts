import type { StoredContent } from "./content"
import { parseTarget, type LinkTarget } from "./links"
import { textsOfKind, type PlacedText } from "./texts-of-kind"

/** A link with a target, and its place in content. There may be no such target. */
export type LinkReference = PlacedText & LinkTarget

/** Every link with a target in the content of a type. */
export const linkReferences = (
  type: string,
  content: StoredContent
): LinkReference[] =>
  textsOfKind("link", type, content).flatMap((place) => {
    const target = parseTarget(place.value)
    return target ? [{ ...place, ...target }] : []
  })
