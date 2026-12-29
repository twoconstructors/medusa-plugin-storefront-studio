import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { checkDraftStep } from "./steps/check-draft"
import { checkProductStep } from "./steps/check-product"
import { createEntryStep } from "./steps/create-entry"
import { findWarningsStep } from "./steps/find-warnings"
import { firstContentStep } from "./steps/first-content"

export type CreateEntryWorkflowInput = {
  /** Such as `page`. */
  type: string
  /** For the type `product` only, which needs it: the product to describe. */
  product_id?: string | null
  /**
   * `{ title, slug, sales_channel_ids, fields, translations, blocks }`. What is
   * left out is stored empty, and without `sales_channel_ids` it is for all
   * channels. Not for the type `product`, whose first draft is made from Medusa's
   * texts, nor for the type `settings`, whose first draft is empty.
   */
  content?: unknown
  user_id: string | null
}

/**
 * Creates an entry with a draft. It is not live until it is published. A product
 * has at most one, and there is one default set of `settings`: when there is one
 * already, it is returned as it is, and stays when a later step fails.
 */
export const storefrontStudioCreateEntryWorkflow = createWorkflow(
  "storefront-studio-create-entry",
  function (input: CreateEntryWorkflowInput) {
    const first = firstContentStep({
      type: input.type,
      product_id: input.product_id,
      content: input.content,
    })
    const content = checkDraftStep({ type: input.type, content: first })
    const entry = createEntryStep({
      type: input.type,
      record_id: input.product_id,
      content,
      user_id: input.user_id,
    })
    checkProductStep(transform(entry, ({ product_id }) => product_id))
    const warnings = findWarningsStep(entry)
    return new WorkflowResponse({ entry, warnings })
  }
)
