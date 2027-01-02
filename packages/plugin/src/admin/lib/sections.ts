import type { Location } from "react-router-dom"
import type { RecordKind } from "../../definitions/records"
import { isRecord } from "../../definitions/is-record"
import { READ_IMAGES, READ_MESSAGES, READ_PRODUCTS } from "../../constants"

export const PAGES_PATH = "/storefront/pages"

/** Above the address of every content type that the store adds. */
export const CONTENT_PATH = "/storefront/content"

/** Stands where the id would be in the address of an entry that is not stored. */
export const NEW_ENTRY = "create"

export const MEDIA_PATH = "/storefront/media"

export const MESSAGES_PATH = "/storefront/messages"

export const REDIRECTS_PATH = "/storefront/redirects"

/** Stands where the id would be in the address of the import. */
export const IMPORT = "import"

export const PRODUCTS_PATH = "/storefront/products"

export const POSTS_PATH = "/storefront/posts"

/** The filter of that list by a category. */
export const POSTS_BY_CATEGORY = "category_id"

/** The posts of a category, in their list. */
export const postsOf = (categoryId: string) => ({
  pathname: POSTS_PATH,
  search: `?${POSTS_BY_CATEGORY}=${categoryId}`,
})

/** Of posts. Those of products are Medusa's. */
export const CATEGORIES_PATH = "/storefront/categories"

export const MENUS_PATH = "/storefront/menus"

export const SETTINGS_PATH = "/storefront/settings"

/**
 * The screen that has the entries of a type: the list that their editor opens over, or
 * of the settings the form of the default ones. Of collections and categories it is
 * Medusa's own list.
 */
export const listPath = (type: string): string => LIST_PATHS[type] ?? `${CONTENT_PATH}/${type}`

const LIST_PATHS: Record<string, string> = {
  page: PAGES_PATH,
  post: POSTS_PATH,
  post_category: CATEGORIES_PATH,
  product: PRODUCTS_PATH,
  collection: "/collections",
  category: "/categories",
  menu: MENUS_PATH,
  settings: SETTINGS_PATH,
}

/** Whose site settings an entry is: those of one sales channel, or `null` for the default. */
export const settingsChannelOf = ({
  placements = [],
}: {
  placements?: { sales_channel_id: string | null }[]
}): string | null => placements[0]?.sales_channel_id ?? null

/**
 * Where an entry is edited. The default settings are the section itself, and only those
 * of one sales channel have an address with their id.
 */
export const editorPath = (entry: {
  type: string
  id: string
  /** Needed for site settings. */
  placements?: { sales_channel_id: string | null }[]
}) =>
  entry.type === "settings" && settingsChannelOf(entry) === null
    ? SETTINGS_PATH
    : `${EDITOR_PATHS[entry.type] ?? listPath(entry.type)}/${entry.id}`

/** Of those that have no list of ours. */
const EDITOR_PATHS: Record<string, string> = {
  collection: "/storefront/collections",
  // Those of the blog are at `CATEGORIES_PATH`.
  category: "/storefront/product-categories",
}

/** Medusa's own page of a record. */
export const medusaRecordPath = ({
  kind,
  id,
}: {
  kind: RecordKind
  id: string
}): string => `/${MEDUSA_LISTS[kind]}/${id}`

const MEDUSA_LISTS: Record<RecordKind, string> = {
  product: "products",
  collection: "collections",
  category: "categories",
}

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

export type SectionGroup = {
  label: string
  sections: {
    label: string
    path: string
    /** Medusa's permissions that a role needs to open it. That on content is the default. */
    permissions?: string[]
  }[]
}

/**
 * The plugin's own sections, by the keys of their texts. One is added here when its
 * screen exists. `useSectionGroups` adds those of the store's content types.
 */
export const sectionGroups: SectionGroup[] = [
  {
    label: "storefrontStudio.menu.website",
    sections: [
      { label: "storefrontStudio.pages.title", path: PAGES_PATH },
      { label: "storefrontStudio.menus.title", path: MENUS_PATH },
      { label: "storefrontStudio.redirects.title", path: REDIRECTS_PATH },
      { label: "storefrontStudio.media.title", path: MEDIA_PATH, permissions: [READ_IMAGES] },
      {
        label: "storefrontStudio.messages.title",
        path: MESSAGES_PATH,
        permissions: [READ_MESSAGES],
      },
    ],
  },
  {
    label: "storefrontStudio.menu.blog",
    sections: [
      { label: "storefrontStudio.posts.title", path: POSTS_PATH },
      { label: "storefrontStudio.categories.title", path: CATEGORIES_PATH },
    ],
  },
  {
    label: "storefrontStudio.menu.store",
    sections: [
      {
        label: "storefrontStudio.products.title",
        path: PRODUCTS_PATH,
        permissions: READ_PRODUCTS,
      },
    ],
  },
  {
    label: "storefrontStudio.menu.configuration",
    sections: [
      { label: "storefrontStudio.settings.title", path: SETTINGS_PATH },
    ],
  },
]
