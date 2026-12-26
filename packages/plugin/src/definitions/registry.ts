import { callToActionBlock } from "./blocks/call-to-action"
import { faqBlock } from "./blocks/faq"
import { heroBlock } from "./blocks/hero"
import { imageWithTextBlock } from "./blocks/image-with-text"
import { productGridBlock } from "./blocks/product-grid"
import { richTextBlock } from "./blocks/rich-text"
import { pageType } from "./content-types/page"
import type { ContentTypeDefinition, Definition } from "./define"

const byType = <Defined extends { type: string }>(
  definitions: Defined[]
): ReadonlyMap<string, Defined> =>
  new Map(definitions.map((definition) => [definition.type, definition]))

export const contentTypes = byType<ContentTypeDefinition>([pageType])

/** In the order in which an editor is offered them. */
export const blockTypes = byType<Definition>([
  heroBlock,
  productGridBlock,
  imageWithTextBlock,
  richTextBlock,
  faqBlock,
  callToActionBlock,
])
