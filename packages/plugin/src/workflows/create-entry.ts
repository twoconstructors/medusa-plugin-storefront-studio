import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { contentTypes, RECORD_KEYS, recordIn } from "../definitions"
import { checkChannelStep } from "./steps/check-channel"
import { checkDraftStep } from "./steps/check-draft"
import { checkRecordStep } from "./steps/check-record"
import { copyStep } from "./steps/copy"
import { createEntryStep } from "./steps/create-entry"
import { findWarningsStep } from "./steps/find-warnings"
import { firstContentStep } from "./steps/first-content"

export type CreateEntryWorkflowInput = {
  /** Such as `page`. */
  type: string
  /** For the type `product` only, which needs it: the product to describe. */
  product_id?: string | null
  /** The same for the type `collection`. */
  collection_id?: string | null
  /** The same for the type `category`. */
  category_id?: string | null
  /**
   * For the types `settings` and `menu` only: the sales channel whose own it is.
   * Without it, or with `null`, it is the default.
   */
  sales_channel_id?: string | null
  /**
   * For a channel's own `settings` only: the first draft is a copy of the default
   * set's, with its translations. Otherwise it is empty.
   */
  copy_default?: boolean
  /** For the type `menu` only, which needs it: its place, such as `header`. */
  role?: string | null
  /**
   * For the type `menu` only: the id of a menu whose draft the first one copies,
   * with its translations. Otherwise it has no items.
   */
  copy_from?: string | null
  /**
   * `{ title, slug, sales_channel_ids, fields, translations, blocks }`. What is
   * left out is stored empty, and without `sales_channel_ids` it is for all
   * channels. Not for a type that describes a record of Medusa, whose first draft is
   * made from Medusa's texts, nor for the type `settings`. One of the type `menu`
   * can have a `title`.
   */
  content?: unknown
  user_id: string | null
}

/**
 * Creates an entry with a draft. It is not live until it is published. A product,
 * a collection or a category has at most one, and there is one default set of
 * `settings` and at most one for each sales channel, and the same goes for the
 * menus of each place. When there is one already, it is returned as it is, and
 * stays when a later step fails.
 */
export const storefrontStudioCreateEntryWorkflow = createWorkflow(
  "storefront-studio-create-entry",
  function (input: CreateEntryWorkflowInput) {
    const first = firstContentStep({
      type: input.type,
      product_id: input.product_id,
      collection_id: input.collection_id,
      category_id: input.category_id,
      sales_channel_id: input.sales_channel_id,
      copy_default: input.copy_default,
      role: input.role,
      copy_from: input.copy_from,
      content: input.content,
    })
    const place = transform(input, ({ sales_channel_id }) => ({
      sales_channel_id: sales_channel_id ?? null,
    }))
    const checked = checkDraftStep({ type: input.type, content: first })
    // After the check of the draft, which refuses a channel for other types.
    checkChannelStep(place)
    const copy = copyStep(
      transform(input, ({ type, copy_default, copy_from }) => ({
        type,
        copy_default: copy_default ?? false,
        copy_from: copy_from ?? null,
      }))
    )
    // A copy is of what is stored, so it was checked before. One that is wanted and
    // missing stays `null`, so that no empty entry is stored in its place.
    const content = transform(
      { input, checked, copy },
      ({ input: { copy_default, copy_from }, checked, copy }) =>
        copy_default || (copy_from ?? null) !== null
          ? copy && { ...copy, title: checked.title }
          : checked
    )
    const recordId = transform(input, (input) => {
      const kind = contentTypes.get(input.type)?.record
      return kind === undefined ? null : input[RECORD_KEYS[kind]]
    })
    const entry = createEntryStep({
      type: input.type,
      record_id: recordId,
      sales_channel_id: place.sales_channel_id,
      place: input.role,
      content,
      user_id: input.user_id,
    })
    checkRecordStep(transform(entry, recordIn))
    // Again, because the channel can have been deleted meanwhile: whoever deletes
    // the entry of a deleted channel may have looked for this one before it was
    // stored, and would not look again.
    checkChannelStep(place).config({ name: "check-channel-again" })
    const warnings = findWarningsStep(entry)
    return new WorkflowResponse({ entry, warnings })
  }
)
