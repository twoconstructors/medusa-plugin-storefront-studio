import type { ComponentType } from "react"
import type {
  Block,
  CallToActionFields,
  ContactFormFields,
  FaqFields,
  HeroFields,
  ImageWithTextFields,
  ProductGridFields,
  RichTextFields,
} from "./types.js"

/**
 * A component for every block that the plugin has. With this type, TypeScript
 * names the ones that a storefront lacks, also after an update that adds a block.
 */
export type BuiltInBlockComponents = {
  hero: ComponentType<Block<HeroFields>>
  product_grid: ComponentType<Block<ProductGridFields>>
  image_with_text: ComponentType<Block<ImageWithTextFields>>
  rich_text: ComponentType<Block<RichTextFields>>
  faq: ComponentType<Block<FaqFields>>
  contact_form: ComponentType<Block<ContactFormFields>>
  call_to_action: ComponentType<Block<CallToActionFields>>
}

/** A component of the storefront for each type of block. */
export type BlockComponents = Partial<BuiltInBlockComponents> & {
  // Only the storefront knows the fields of a block that its store has added.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [type: string]: ComponentType<Block<any>> | undefined
}

/** Renders each block with its component. A type without one is left out. */
export function ContentBlocks({
  blocks,
  components,
}: {
  blocks: Block[]
  components: BlockComponents
}) {
  return blocks.map(({ id, type, fields }) => {
    const Component = Object.hasOwn(components, type)
      ? components[type]
      : undefined
    return Component && <Component key={id} id={id} type={type} fields={fields} />
  })
}
