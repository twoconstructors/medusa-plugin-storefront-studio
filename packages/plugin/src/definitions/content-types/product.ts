import type { ContentTypeDefinition } from "../define"
import { field } from "../fields"

/** The rich description of a product, which has its name, address and channels. */
export const productType: ContentTypeDefinition = {
  type: "product",
  label: "Product description",
  model: "StorefrontStudioProductDescription",
  record: "product",
  fields: {
    description: field.richText({ required: true }),
  },
}
