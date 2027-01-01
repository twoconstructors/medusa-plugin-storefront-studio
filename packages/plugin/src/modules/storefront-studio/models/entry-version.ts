import { model } from "@medusajs/framework/utils"
import type { StoredContent } from "../../../definitions/content"
import { entryColumns } from "../columns"
import type { Refusal } from "../schedule"

/**
 * The draft of an entry, the version that is to go live at a chosen time, if there
 * is one, and every version that was published.
 */
export const StorefrontStudioEntryVersion = model
  .define("storefront_studio_entry_version", {
    ...entryColumns("sfver"),
    /** Counts up within the entry. Only a published version has one. */
    number: model.number().nullable(),
    status: model.enum(["draft", "scheduled", "published"]),
    /** Raised by each save. The other versions keep the one they came from. */
    revision: model.number(),
    /** The same as in `content`, for lists to search and sort. */
    title: model.text(),
    slug: model.text(),
    content: model.json<StoredContent>(),
    /**
     * When a scheduled version goes live. The published one that comes from it
     * keeps the time.
     */
    starts_at: model.dateTime().nullable(),
    /** The day of `starts_at` where the editor was, for a post without a date. */
    starts_on: model.text().nullable(),
    /** When the entry goes offline, while this version is live. */
    ends_at: model.dateTime().nullable(),
    /** Why the last of these times passed without effect. It is not tried again. */
    refusal: model.json<Refusal>().nullable(),
    created_by: model.text().nullable(),
    updated_by: model.text().nullable(),
  })
  .indexes([
    { on: ["entry_id"], unique: true, where: { status: "draft" } },
    {
      // The generated name would be that of the index above.
      name: "IDX_storefront_studio_entry_version_scheduled_unique",
      on: ["entry_id"],
      unique: true,
      where: { status: "scheduled" },
    },
    // What the job looks for every minute.
    { on: ["starts_at"], where: { status: "scheduled" } },
    { on: ["ends_at"], where: { ends_at: { $ne: null } } },
    {
      on: ["entry_id", "number"],
      unique: true,
      where: { number: { $ne: null } },
    },
  ])
  .skipDeletedAtIndex()
