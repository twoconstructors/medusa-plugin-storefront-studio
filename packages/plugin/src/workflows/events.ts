/**
 * What a store can subscribe to. Each has `{ id, type, slug, locales }`. A
 * publish that changed the address adds `previous_slug`, and the `slug` of a
 * deleted entry is `null` when it was not live. `locales` is a list of
 * `{ locale, slug }`, with `previous_slug` as well, for the languages that have
 * an address of their own or had one before the publish.
 */
export const EntryEvents = {
  PUBLISHED: "storefront_studio.entry.published",
  UNPUBLISHED: "storefront_studio.entry.unpublished",
  DELETED: "storefront_studio.entry.deleted",
} as const

/**
 * Has `{ role, sales_channel_id, entry_id, previous_entry_id }`. A `null`
 * channel is the default. `entry_id` is `null` when a channel's own placement
 * was removed, and `previous_entry_id` when there was none before.
 */
export const PlacementEvents = {
  CHANGED: "storefront_studio.placement.changed",
} as const
