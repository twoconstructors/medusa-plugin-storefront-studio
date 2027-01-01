/**
 * What a store can subscribe to. Each has
 * `{ id, type, product_id, collection_id, category_id, slug, locales }`. Of the
 * three ids of Medusa's records, one is there for an entry that describes such a
 * record, and the others are `null`. It has no address, so its `slug` is always
 * `null` too. A publish that changed the address adds `previous_slug`, and the `slug`
 * of a deleted entry is `null` when it was not live. `locales` is a list of
 * `{ locale, slug }`, with `previous_slug` as well, for the languages that have an
 * address of their own or had one before the publish.
 */
export const EntryEvents = {
  PUBLISHED: "storefront_studio.entry.published",
  UNPUBLISHED: "storefront_studio.entry.unpublished",
  DELETED: "storefront_studio.entry.deleted",
} as const

/**
 * Sent when an alt text of an image was changed, in the original or in another
 * language, but not in Medusa's own screen. Has `{ id, entries }`. `entries` are
 * those that are live with the image, each as an entry's own event has it. One that
 * got the image in Medusa's screen is not among them.
 */
export const ImageEvents = {
  UPDATED: "storefront_studio.image.updated",
} as const

/**
 * Sent when a visitor sent a message through a contact form. Has
 * `{ id, entry_id, entry_type, block_id, locale, sales_channel_id }`. `locale` is
 * `null` for the original, and the channel when it could be one of several. What
 * the visitor wrote is not in it: an event bus can keep its events, also after the
 * message is deleted.
 */
export const FormEvents = {
  SUBMITTED: "storefront_studio.form.submitted",
} as const

/**
 * Has `{ role, sales_channel_id, entry_id, previous_entry_id }`. A `null`
 * channel is the default. `entry_id` is `null` when a channel's own placement
 * was removed, and `previous_entry_id` when there was none before.
 */
export const PlacementEvents = {
  CHANGED: "storefront_studio.placement.changed",
} as const

/**
 * Each has `{ id }`, and there is one event for each redirect. Ask again for every
 * address that had no page: a redirect can have its target from now on, or none.
 */
export const RedirectEvents = {
  CREATED: "storefront_studio.redirect.created",
  UPDATED: "storefront_studio.redirect.updated",
  DELETED: "storefront_studio.redirect.deleted",
} as const
