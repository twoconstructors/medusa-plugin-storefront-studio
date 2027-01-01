import type { ContentTypeDefinition } from "../define"
import { field } from "../fields"

/** What a storefront shows with a collection, which has its name and address. */
export const collectionType: ContentTypeDefinition = {
  type: "collection",
  label: "Collection content",
  model: "StorefrontStudioCollectionContent",
  isAddressed: false,
  hasBlocks: true,
  record: "collection",
  fields: {
    /** Not required: some collections have only blocks. */
    description: field.richText(),
  },
}
