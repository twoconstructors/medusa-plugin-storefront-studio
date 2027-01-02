import type { QueryKey } from "@tanstack/react-query"

/** Begins the key of every query of ours, because the dashboard has them all in one. */
const QUERY_KEY = "storefront-studio"

/** As Medusa's dashboard has it, for which a plugin has to write its own. */
const keysOf = (resource: string) => {
  const all = [QUERY_KEY, resource]
  return {
    all,
    lists: () => [...all, "list"],
    list: (query: unknown) => [...all, "list", query],
    details: () => [...all, "detail"],
    detail: (...of: unknown[]) => [...all, "detail", ...of],
  }
}

/** The lists of entries of any type, and an entry that an editor has opened. */
export const entryKeys = keysOf("entries")
/** Published versions, which never change, and the lists of them. */
export const versionKeys = keysOf("versions")
/** What visitors see of an entry now. */
export const liveKeys = keysOf("live")
/** Medusa's products, collections and categories, with what describes them. */
export const recordKeys = keysOf("records")
/** Which entry is used where, such as the homepages. */
export const placementKeys = keysOf("placements")
/** What links lead to, and what that is called. */
export const linkKeys = keysOf("links")
/** What a link or a field can name. */
export const choiceKeys = keysOf("choices")
export const redirectKeys = keysOf("redirects")
export const imageKeys = keysOf("images")
export const messageKeys = keysOf("messages")
/** Medusa's products without what describes them, and the names of collections too. */
export const productKeys = keysOf("products")
export const channelKeys = keysOf("sales-channels")
export const languageKeys = keysOf("languages")
export const definitionKeys = keysOf("definitions")
export const storefrontKeys = keysOf("storefronts")
export const userKeys = keysOf("users")
export const versionNoteKeys = keysOf("plugin-version")

/**
 * The dashboard's own, for Medusa's screens of translations. It keeps what it has loaded
 * for 90 seconds, and a publish changes the texts there.
 */
const MEDUSA_TRANSLATIONS: QueryKey[] = [
  ["translations"],
  ["translation_statistics"],
  ["translation_entities"],
]

/**
 * What each change makes out of date, for `useRefresh`. Never the draft that an editor
 * has opened, which goes on from the answers to its saves.
 */
export const touched = {
  /** A draft that is new, or has another title or address. */
  drafts: [entryKeys.lists(), recordKeys.lists()],
  /** What visitors see, which other screens name or count too. */
  content: [
    entryKeys.lists(),
    recordKeys.lists(),
    liveKeys.all,
    placementKeys.all,
    linkKeys.all,
    redirectKeys.lists(),
    imageKeys.all,
    ...MEDUSA_TRANSLATIONS,
  ],
  /** What is not loaded again by itself after a publish. */
  published: [linkKeys.all, ...MEDUSA_TRANSLATIONS],
  homepages: [placementKeys.all, entryKeys.lists(), channelKeys.all],
  /** Of which each belongs to a channel, which can be gone. */
  settings: [entryKeys.lists(), channelKeys.all],
  menus: [entryKeys.lists(), channelKeys.all],
  redirects: [redirectKeys.all, linkKeys.all, channelKeys.all],
  messages: [messageKeys.all],
  /** Of which one that is deleted takes its alt texts along. */
  images: [imageKeys.all, ...MEDUSA_TRANSLATIONS],
  /** Not the image itself, whose form has what was typed. */
  imageTexts: [imageKeys.lists(), ...MEDUSA_TRANSLATIONS],
  /** For a change that is only in a draft until the editor saves it. */
  nothing: [],
} satisfies Record<string, QueryKey[]>
