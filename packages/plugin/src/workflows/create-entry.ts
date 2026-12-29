import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkChannelStep } from "./steps/check-channel"
import { checkDraftStep } from "./steps/check-draft"
import { checkProductStep } from "./steps/check-product"
import { copyDefaultStep } from "./steps/copy-default"
import { createEntryStep } from "./steps/create-entry"
import { findWarningsStep } from "./steps/find-warnings"
import { firstContentStep } from "./steps/first-content"

export type CreateEntryWorkflowInput = {
  /** Such as `page`. */
  type: string
  /** For the type `product` only, which needs it: the product to describe. */
  product_id?: string | null
  /**
   * For the type `settings` only: the sales channel whose own set it is. Without
   * it, or with `null`, it is the default set.
   */
  sales_channel_id?: string | null
  /**
   * For a channel's own `settings` only: the first draft is a copy of the default
   * set's, with its translations. Otherwise it is empty.
   */
  copy_default?: boolean
  /**
   * `{ title, slug, sales_channel_ids, fields, translations, blocks }`. What is
   * left out is stored empty, and without `sales_channel_ids` it is for all
   * channels. Not for the type `product`, whose first draft is made from Medusa's
   * texts, nor for the type `settings`.
   */
  content?: unknown
  user_id: string | null
}

/**
 * Creates an entry with a draft. It is not live until it is published. A product
 * has at most one, and there is one default set of `settings` and at most one for
 * each sales channel: when there is one already, it is returned as it is, and stays
 * when a later step fails.
 */
export const storefrontStudioCreateEntryWorkflow = createWorkflow(
  "storefront-studio-create-entry",
  function (input: CreateEntryWorkflowInput) {
    const first = firstContentStep({
      type: input.type,
      product_id: input.product_id,
      sales_channel_id: input.sales_channel_id,
      copy_default: input.copy_default,
      content: input.content,
    })
    const place = transform(input, ({ sales_channel_id }) => ({
      sales_channel_id: sales_channel_id ?? null,
    }))
    const checked = checkDraftStep({ type: input.type, content: first })
    // After the check of the draft, which refuses a channel for other types.
    checkChannelStep(place)
    const copy = copyDefaultStep(
      transform(input, ({ type, copy_default }) => ({
        type,
        copy_default: copy_default ?? false,
      }))
    )
    // A copy is of what is stored, so it was checked before. One that is wanted and
    // missing stays `null`, so that no empty entry is stored in its place.
    const content = transform(
      { input, checked, copy },
      ({ input, checked, copy }) => (input.copy_default ? copy : checked)
    )
    const entry = createEntryStep({
      type: input.type,
      record_id: input.product_id,
      sales_channel_id: place.sales_channel_id,
      content,
      user_id: input.user_id,
    })
    checkProductStep(transform(entry, ({ product_id }) => product_id))
    // Again, because the channel can have been deleted meanwhile: whoever deletes
    // the entry of a deleted channel may have looked for this one before it was
    // stored, and would not look again.
    checkChannelStep(place).config({ name: "check-channel-again" })
    const warnings = findWarningsStep(entry)
    return new WorkflowResponse({ entry, warnings })
  }
)
