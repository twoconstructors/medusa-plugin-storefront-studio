/**
 * The form of the site settings from top to bottom. Each group has its texts below
 * `storefrontStudio.settings.groups`, and here the names of its fields.
 */
export const SETTINGS_GROUPS = [
  { name: "shop", fields: ["site_name", "logo", "footer_text"] },
  { name: "contact", fields: ["email", "phone"] },
  { name: "announcement", fields: ["announcement"] },
  { name: "social", fields: ["social_links"] },
  { name: "search", fields: ["seo_title", "seo_description", "seo_image"] },
] as const
