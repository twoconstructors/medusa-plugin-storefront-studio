import type { ContentTypeDefinition } from "../define"
import { field } from "../fields"

export const pageType: ContentTypeDefinition = {
  type: "page",
  label: "Page",
  model: "StorefrontStudioPage",
  isAddressed: true,
  hasBlocks: true,
  fields: {
    seo_title: field.text({ label: "Title" }),
    seo_description: field.textarea({ label: "Description" }),
    seo_image: field.image({ label: "Sharing image" }),
    hide_from_search: field.boolean({ label: "Hide from search engines" }),
  },
}
