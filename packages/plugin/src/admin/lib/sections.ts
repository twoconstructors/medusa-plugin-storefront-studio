import type { Location } from "react-router-dom"
import { isRecord } from "../../definitions/is-record"

export const PAGES_PATH = "/storefront/pages"

/** Stands where the id would be in the address of a page that is not stored. */
export const NEW_PAGE = "create"

export const MEDIA_PATH = "/storefront/media"

export const PRODUCTS_PATH = "/storefront/products"

export const SETTINGS_PATH = "/storefront/settings"

/**
 * The screen that has the entries of a type: the list that their editor opens over, or
 * of the settings the form itself.
 */
export const listPath = (type: string): string =>
  type === "product"
    ? PRODUCTS_PATH
    : type === "settings"
      ? SETTINGS_PATH
      : PAGES_PATH

/** Where an entry is edited. The settings have no list, so no id is needed. */
export const editorPath = ({ type, id }: { type: string; id: string }) =>
  type === "settings" ? SETTINGS_PATH : `${listPath(type)}/${id}`

/** Medusa's own page of a product. */
export const medusaProductPath = (id: string) => `/products/${id}`

/** A screen outside our section that an editor was opened from, and leads back to. */
export type OpenedFrom = Pick<Location, "pathname" | "search">

/**
 * What the browser's history keeps beside the address of an editor. It is there again
 * after a reload, and does not go along when the address is copied.
 */
export const openedFromState = ({ pathname, search }: OpenedFrom) => ({
  openedFrom: { pathname, search },
})

/** `undefined` for an editor that was opened over its own list. */
export function openedFromIn(state: unknown): OpenedFrom | undefined {
  const from = isRecord(state) ? state.openedFrom : undefined
  return isRecord(from) &&
    typeof from.pathname === "string" &&
    typeof from.search === "string"
    ? { pathname: from.pathname, search: from.search }
    : undefined
}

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
  {
    label: "storefrontStudio.menu.configuration",
    sections: [
      { label: "storefrontStudio.settings.title", path: SETTINGS_PATH },
    ],
  },
]
