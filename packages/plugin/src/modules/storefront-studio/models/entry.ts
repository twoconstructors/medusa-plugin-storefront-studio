import { model } from "@medusajs/framework/utils"

/** What is live. Otherwise `title` is `""`, and `slug` and `published_at` are `null`. */
export const StorefrontStudioEntry = model
  .define("storefront_studio_entry", {
    id: model.id({ prefix: "sfentry" }).primaryKey(),
    type: model.text(),
    title: model.text().translatable().default(""),
    /** The whole address, without the leading slash. */
    slug: model.text().nullable(),
    /** The Medusa record the entry describes, such as a product. */
    record_id: model.text().nullable(),
    /** `false` for an entry that is only in the channels of its rows for them. */
    all_channels: model.boolean().default(true),
    published_at: model.dateTime().nullable(),
    /**
     * The version whose translations Medusa has. A publish writes them after its
     * own transaction, so this is not the live version in between.
     */
    texts_version_id: model.text().nullable(),
  })
  .indexes([
    // Not unique: two channels may each have a page with one address.
    { on: ["type", "slug"], where: { slug: { $ne: null } } },
    // The order of the public list, for the entries that are live.
    { on: ["type", "published_at", "id"], where: { slug: { $ne: null } } },
  ])
  .skipDeletedAtIndex()
