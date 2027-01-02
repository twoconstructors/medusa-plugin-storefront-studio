import { z } from "@medusajs/framework/zod"
import { isDay } from "../../../../definitions/fields"
import { isStorableText } from "../../../../definitions/storable-text"
import {
  entryMarks,
  entryOrders,
  translationStates,
} from "../../../../modules/storefront-studio/entries"
import { dateFilter, oneOrSeveral, searchText } from "../../../utils/filter-query"
import { isNestedTooDeeply } from "../../../utils/nesting"
import { pageQuery } from "../../../utils/page-query"

const ids = oneOrSeveral(searchText, "This id cannot be searched for.")

export const AdminListEntries = z.object({
  type: searchText.optional(),
  /** Looked for in the draft's title and slug. */
  q: searchText.optional(),
  id: ids.optional(),
  /** What the entry is used for, such as `homepage` or `menu:header`. */
  role: ids.optional(),
  status: oneOrSeveral(
    z.enum(entryMarks),
    `A status is one of: ${entryMarks.join(", ")}.`
  ).optional(),
  sales_channel_id: ids.optional(),
  /** The id of a category of posts. */
  category_id: ids.optional(),
  translations: oneOrSeveral(
    z.enum(translationStates),
    `Translations are one of: ${translationStates.join(", ")}.`
  ).optional(),
  created_at: dateFilter.optional(),
  /** When the draft was last saved. */
  updated_at: dateFilter.optional(),
  order: z.enum(entryOrders).default("-updated_at"),
  ...pageQuery,
})
export type AdminListEntries = z.infer<typeof AdminListEntries>

/** A day such as `2027-01-31`. */
const day = z.string().refine(isDay, 'This must be a day such as "2027-01-31".')

/** A time such as `2027-01-31T09:00:00Z`, or with an offset in place of the `Z`. */
const time = z.iso
  .datetime({
    offset: true,
    error: 'This must be a time such as "2027-01-31T09:00:00Z".',
  })
  .transform((text) => new Date(text))

export const AdminPublishEntry = z.object({
  revision: z.number().int(),
  /** Where the editor is, for a post that has no date yet. */
  today: day.optional(),
  /** When it goes offline, `null` for never. Without it, that stays as it is. */
  ends_at: time.nullish(),
})
export type AdminPublishEntry = z.infer<typeof AdminPublishEntry>

export const AdminScheduleEntry = z.object({
  /** Of the draft. Without it, only the times of what is scheduled change. */
  revision: z.number().int().optional(),
  starts_at: time,
  /** When it goes offline again, as in a publish. */
  ends_at: time.nullish(),
  /** The day of `starts_at` where the editor is, for a post that has no date yet. */
  day: day.optional(),
})
export type AdminScheduleEntry = z.infer<typeof AdminScheduleEntry>

export const AdminChangeEnd = z.object({ ends_at: time.nullable() })
export type AdminChangeEnd = z.infer<typeof AdminChangeEnd>

export const AdminListVersions = z.object(pageQuery)
export type AdminListVersions = z.infer<typeof AdminListVersions>

/** For a change that sends no content, such as a restore. */
export const AdminChangeRevision = z.object({ revision: z.number().int() })
export type AdminChangeRevision = z.infer<typeof AdminChangeRevision>

export const AdminCreatePreviewToken = z.object({
  /** The number of a published version. Without it, the token is for the draft. */
  version: z.number().int().positive().nullish(),
})
export type AdminCreatePreviewToken = z.infer<typeof AdminCreatePreviewToken>

/*
 * The content is checked by the workflow, which reports every problem with its
 * path. Medusa makes a plain object schema strict, so an unknown key would get
 * an answer of its own here; behind a `transform` it stays loose. Only content that
 * is nested too deeply is refused here, because it would not reach the workflow.
 */

const shallow = [
  (body: object) => !isNestedTooDeeply(body),
  "The content is nested too deeply.",
] as const

export const AdminCreateEntry = z
  .looseObject({
    type: z.string(),
    /** For the type `product`: a create returns the entry that it has already. */
    product_id: z.string().nullish(),
    /** The same for the type `collection`. */
    collection_id: z.string().nullish(),
    /** The same for the type `category`. */
    category_id: z.string().nullish(),
    /** For the types `settings` and `menu`: whose set it is, `null` for the default. */
    sales_channel_id: z
      .string()
      .refine(isStorableText, "This is not the id of a sales channel.")
      .nullish(),
    /** For a channel's own `settings`: starts from the draft of the default. */
    copy_default: z.boolean().optional(),
    /** For the type `menu`: its place, such as `header`. */
    role: z.string().nullish(),
    /** For the type `menu`: the id of one whose draft it starts from. */
    copy_from: z.string().nullish(),
  })
  .refine(...shallow)
  .transform(
    ({
      type,
      product_id,
      collection_id,
      category_id,
      sales_channel_id,
      copy_default,
      role,
      copy_from,
      ...content
    }) => ({
      type,
      product_id,
      collection_id,
      category_id,
      sales_channel_id,
      copy_default,
      role,
      copy_from,
      content,
    })
  )
export type AdminCreateEntry = z.infer<typeof AdminCreateEntry>

export const AdminSaveDraft = z
  .looseObject({ revision: z.number().int() })
  .refine(...shallow)
  .transform(({ revision, ...content }) => ({ revision, content }))
export type AdminSaveDraft = z.infer<typeof AdminSaveDraft>
