import { model } from "@medusajs/framework/utils"
import { entryColumns } from "../columns"

/** A sales channel of an entry that is not in all channels. */
export const StorefrontStudioEntryChannel = model
  .define("storefront_studio_entry_channel", {
    ...entryColumns("sfchan"),
    sales_channel_id: model.text(),
  })
  .indexes([
    {
      // The generated name has 68 characters, and PostgreSQL cuts it at 63.
      name: "IDX_storefront_studio_entry_channel_unique",
      on: ["entry_id", "sales_channel_id"],
      unique: true,
    },
    // For the entries of a storefront's channels.
    { on: ["sales_channel_id"] },
  ])
  .skipDeletedAtIndex()
