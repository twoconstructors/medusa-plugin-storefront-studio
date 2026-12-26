import { model } from "@medusajs/framework/utils"
import { blockColumns } from "medusa-plugin-storefront-studio/blocks"

/** A published Team block. Its members are in a table of their own. */
export const Team = model
  .define("team", {
    ...blockColumns("team"),
    heading: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])
