import type { ContentTypeDefinition } from "../define"
import { field } from "../fields"

/** What a storefront shows with a product category, which has its name and address. */
export const categoryType: ContentTypeDefinition = {
  type: "category",
  label: "Category content",
  model: "StorefrontStudioCategoryContent",
  isAddressed: false,
  hasBlocks: true,
  record: "category",
  fields: {
    /** Not required: some categories have only blocks. */
    description: field.richText(),
  },
}
