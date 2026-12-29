import type { ContentTypeDefinition } from "../define"
import { field } from "../fields"

/** What every page of a storefront shares, for one sales channel or all others. */
export const settingsType: ContentTypeDefinition = {
  type: "settings",
  label: "Site settings",
  model: "StorefrontStudioSettings",
  isAddressed: false,
  hasBlocks: false,
  role: "settings",
  fields: {
    site_name: field.text({ required: true }),
    logo: field.image(),
    footer_text: field.textarea(),
    email: field.text(),
    phone: field.text(),
    announcement: field.text(),
    social_links: field.list({
      itemLabel: "Social link",
      model: "StorefrontStudioSocialLink",
      fields: {
        network: field.select({
          options: [
            { value: "instagram", label: "Instagram" },
            { value: "facebook", label: "Facebook" },
            { value: "tiktok", label: "TikTok" },
            { value: "youtube", label: "YouTube" },
            { value: "x", label: "X" },
            { value: "linkedin", label: "LinkedIn" },
            { value: "pinterest", label: "Pinterest" },
            { value: "other", label: "Other" },
          ],
        }),
        link: field.link({ required: true }),
      },
    }),
    seo_title: field.text({ label: "Title" }),
    seo_description: field.textarea({ label: "Description" }),
    seo_image: field.image({ label: "Sharing image" }),
  },
}
