import { model } from "@medusajs/framework/utils"
import { blockColumns } from "medusa-plugin-storefront-studio/blocks"

/** A published Testimonial block. */
export const Testimonial = model
  .define("testimonial", {
    ...blockColumns("testi"),
    quote: model.text().translatable(),
    author: model.text().translatable().default(""),
    photo: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])
