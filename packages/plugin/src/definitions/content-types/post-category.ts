import type { ContentTypeDefinition } from "../define"
import { field } from "../fields"

export const POST_CATEGORY = "post_category"

/** A category of posts, which has nothing to do with Medusa's of products. */
export const postCategoryType: ContentTypeDefinition = {
  type: POST_CATEGORY,
  label: "Post category",
  model: "StorefrontStudioPostCategory",
  isAddressed: true,
  hasBlocks: false,
  listed: ["description"],
  fields: {
    description: field.textarea(),
    seo_title: field.text({ label: "Title" }),
    seo_description: field.textarea({ label: "Description" }),
    seo_image: field.image({ label: "Sharing image" }),
    hide_from_search: field.boolean({ label: "Hide from search engines" }),
  },
}
