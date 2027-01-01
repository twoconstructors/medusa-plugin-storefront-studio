import type { ContentTypeDefinition } from "../define"
import { entriesField, field, publishDayField } from "../fields"
import { POST_CATEGORY } from "./post-category"

export const POST = "post"

/** A post of the blog. The Store API has posts in the order of their `date`. */
export const postType: ContentTypeDefinition = {
  type: POST,
  label: "Post",
  model: "StorefrontStudioPost",
  isAddressed: true,
  hasBlocks: true,
  listed: ["cover", "author", "categories", "date"],
  fields: {
    excerpt: field.textarea(),
    cover: field.image({ label: "Cover image" }),
    categories: entriesField({
      entryType: POST_CATEGORY,
      table: { model: "StorefrontStudioPostInCategory", column: "category_id" },
    }),
    author: field.text(),
    date: publishDayField(),
    seo_title: field.text({ label: "Title" }),
    seo_description: field.textarea({ label: "Description" }),
    seo_image: field.image({ label: "Sharing image" }),
    hide_from_search: field.boolean({ label: "Hide from search engines" }),
  },
}
