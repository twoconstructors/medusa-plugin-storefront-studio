import { DocumentText } from "@medusajs/icons"

/** The plugin's own menu. A section is added here when its screen exists. */
export const sectionGroups = [
  {
    label: "storefrontStudio.menu.website",
    sections: [
      {
        label: "storefrontStudio.pages.title",
        path: "/storefront/pages",
        Icon: DocumentText,
      },
    ],
  },
]
