import { model } from "@medusajs/framework/utils"
import { defineModel } from "../columns"
import { StorefrontStudioPostInCategory } from "./post-in-category"
import { StorefrontStudioProductInEntry } from "./product-in-entry"

/**
 * What is live. Otherwise `title` is `""`, and `slug` and `published_at` are
 * `null`. Only `published_at` tells whether it is: an entry that describes a
 * record has no title and no slug either way.
 */
export const StorefrontStudioEntry = defineModel("storefront_studio_entry", {
  id: model.id({ prefix: "sfentry" }).primaryKey(),
  type: model.text(),
  title: model.text().translatable().default(""),
  /** The whole address, without the leading slash, such as `about/team`. */
  slug: model.text().nullable(),
  /** The id of the record of Medusa that the entry describes, such as a product's. */
  record_id: model.text().nullable(),
  /** `false` for an entry that is only in the channels of its rows for them. */
  all_channels: model.boolean().default(true),
  published_at: model.dateTime().nullable(),
  /**
   * The version whose translations Medusa has. A publish writes them after its
   * own transaction, so this is not the live version in between.
   */
  texts_version_id: model.text().nullable(),
  /** Of a live post: the categories that it is in. */
  in_categories: model.hasMany(() => StorefrontStudioPostInCategory, {
    mappedBy: "entry",
  }),
  /** Of a category: the live posts in it. */
  posts: model.hasMany(() => StorefrontStudioPostInCategory, {
    mappedBy: "category",
  }),
  /** The products that it shows while it is live. */
  products: model.hasMany(() => StorefrontStudioProductInEntry, {
    mappedBy: "entry",
  }),
})
  // The database deletes them, so nothing is left that names an entry that is gone.
  .cascades({ delete: ["in_categories", "posts", "products"] })
  .indexes([
    // Not unique: two channels may each have a page with one address.
    { on: ["type", "slug"], where: { slug: { $ne: null } } },
    // The order of the public list, for the entries that are live.
    {
      on: ["type", "published_at", "id"],
      where: { published_at: { $ne: null } },
    },
    // A record has at most one entry of a type.
    {
      on: ["type", "record_id"],
      unique: true,
      where: { record_id: { $ne: null } },
    },
  ])
