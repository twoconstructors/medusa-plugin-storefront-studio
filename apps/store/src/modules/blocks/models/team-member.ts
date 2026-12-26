import { model } from "@medusajs/framework/utils"
import { itemColumns } from "medusa-plugin-storefront-studio/blocks"

/** A member of a published Team block. */
export const TeamMember = model
  .define("team_member", {
    ...itemColumns("teammember"),
    name: model.text().translatable(),
    role: model.text().translatable().default(""),
    photo: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])
