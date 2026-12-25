import { model } from "@medusajs/framework/utils"
import { IMAGE_ID_PREFIX } from "../images"

/** An image of the media library. The file itself is in Medusa's File Module. */
export const StorefrontStudioImage = model
  .define("storefront_studio_image", {
    id: model.id({ prefix: IMAGE_ID_PREFIX }).primaryKey(),
    /** The File Module's id. */
    file_id: model.text(),
    url: model.text(),
    /** What editors call it. The stored file has a name of its own. */
    name: model.text(),
    /** Found in the bytes, such as `image/png`. */
    type: model.text(),
    /** In bytes. */
    size: model.number(),
    /** As a browser shows it. Both `null` for an SVG that does not state them. */
    width: model.number().nullable(),
    height: model.number().nullable(),
    alt: model.text().translatable().default(""),
    /** A user's id. `null` when an API key or other code uploaded it. */
    created_by: model.text().nullable(),
  })
  .skipDeletedAtIndex()
