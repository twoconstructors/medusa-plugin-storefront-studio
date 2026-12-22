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
