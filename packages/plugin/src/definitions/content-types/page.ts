import { define } from "../define"
import { field } from "../fields"

export const pageType = define({
  type: "page",
  label: "Page",
  model: "StorefrontStudioPage",
  fields: {
    seo_title: field.text({ label: "SEO title" }),
    seo_description: field.textarea({ label: "SEO description" }),
    seo_image: field.image({ label: "SEO image" }),
    hide_from_search: field.boolean({ label: "Hide from search engines" }),
  },
})
