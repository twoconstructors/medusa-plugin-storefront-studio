export const PAGES_PATH = "/storefront/pages"

/** Stands where the id would be in the address of a page that is not stored. */
export const NEW_PAGE = "create"

export const MEDIA_PATH = "/storefront/media"

export const PRODUCTS_PATH = "/storefront/products"

/** The list that has the entries of a type, which their editor opens over. */
export const listPath = (type: string): string =>
  type === "product" ? PRODUCTS_PATH : PAGES_PATH

/** Where an entry is edited. */
export const editorPath = ({ type, id }: { type: string; id: string }) =>
  `${listPath(type)}/${id}`

/** The plugin's own menu. A section is added here when its screen exists. */
export const sectionGroups = [
  {
    label: "storefrontStudio.menu.website",
    sections: [
      { label: "storefrontStudio.pages.title", path: PAGES_PATH },
      { label: "storefrontStudio.media.title", path: MEDIA_PATH },
    ],
  },
  {
    label: "storefrontStudio.menu.store",
    sections: [
      { label: "storefrontStudio.products.title", path: PRODUCTS_PATH },
    ],
  },
]
