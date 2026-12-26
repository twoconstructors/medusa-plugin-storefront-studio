import { callToActionBlock } from "./blocks/call-to-action"
import { heroBlock } from "./blocks/hero"
import { imageWithTextBlock } from "./blocks/image-with-text"
import { richTextBlock } from "./blocks/rich-text"
import { pageType } from "./content-types/page"
import type { Definition } from "./define"

const byType = (definitions: Definition[]): ReadonlyMap<string, Definition> =>
  new Map(definitions.map((definition) => [definition.type, definition]))

export const contentTypes = byType([pageType])

/** In the order in which an editor is offered them. */
export const blockTypes = byType([
  heroBlock,
  imageWithTextBlock,
  richTextBlock,
  callToActionBlock,
])
