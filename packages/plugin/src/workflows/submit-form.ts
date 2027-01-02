import {
  createHook,
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import type { FormPlace } from "../modules/storefront-studio/domain/form-messages"
import { FormEvents } from "./events"
import { addFormMessageStep } from "./steps/add-form-message"
import { checkFormStep } from "./steps/check-form"

export type SubmitFormWorkflowInput = {
  /**
   * The form that it was sent through. Whether the visitor could see that is not
   * checked here.
   */
  place: FormPlace
  /** `{ name, email, message }`, as the visitor sent them. */
  fields: unknown
  /** What a store's own check needs, such as the token of a captcha. Not stored. */
  additional_data?: Record<string, unknown> | null
}

/**
 * Stores a visitor's message and announces it. The hook `validate` runs once the
 * fields are checked and before anything is stored, and refuses the message with a
 * `MedusaError`.
 */
export const storefrontStudioSubmitFormWorkflow = createWorkflow(
  "storefront-studio-submit-form",
  function (input: SubmitFormWorkflowInput) {
    const fields = checkFormStep({ fields: input.fields })
    const validate = createHook("validate", {
      place: input.place,
      fields,
      additional_data: input.additional_data,
    })
    const id = addFormMessageStep(
      transform({ input, fields }, ({ input, fields }) => ({
        ...input.place,
        ...fields,
      }))
    )
    emitEventStep({
      eventName: FormEvents.SUBMITTED,
      data: {
        id,
        entry_id: input.place.entry_id,
        entry_type: input.place.entry_type,
        block_id: input.place.block_id,
        locale: input.place.locale,
        sales_channel_id: input.place.sales_channel_id,
      },
    })
    return new WorkflowResponse({ id }, { hooks: [validate] })
  }
)
