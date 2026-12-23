/**
 * What a store can subscribe to. Each has `{ id, type, slug }`. A publish that
 * changed the address adds `previous_slug`, and the `slug` of a deleted entry
 * is `null` when it was not live.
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
