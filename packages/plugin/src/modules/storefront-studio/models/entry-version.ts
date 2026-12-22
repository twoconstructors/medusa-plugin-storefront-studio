import { model } from "@medusajs/framework/utils"
import type { StoredContent } from "../../../definitions/content"
import { entryColumns } from "../columns"

/** The draft of an entry, and every version that was published. */
export const StorefrontStudioEntryVersion = model
  .define("storefront_studio_entry_version", {
    ...entryColumns("sfver"),
    /** Counts up within the entry. A draft has none. */
    number: model.number().nullable(),
    status: model.enum(["draft", "published"]),
    /** Raised by each save. A published version keeps the one it came from. */
    revision: model.number(),
    /** The same as in `content`, for lists to search and sort. */
    title: model.text(),
    slug: model.text(),
    content: model.json<StoredContent>(),
    created_by: model.text().nullable(),
    updated_by: model.text().nullable(),
  })
  .indexes([
    { on: ["entry_id"], unique: true, where: { status: "draft" } },
    {
      on: ["entry_id", "number"],
      unique: true,
      where: { number: { $ne: null } },
    },
  ])
  .skipDeletedAtIndex()
