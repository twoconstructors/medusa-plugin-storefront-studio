import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { parseFormFields } from "../../modules/storefront-studio/domain/form-messages"

/** Returns what a visitor sent as it is stored, or refuses it. */
export const checkFormStep = createStep(
  "check-form",
  async ({ fields }: { fields: unknown }) =>
    new StepResponse(parseFormFields(fields))
)
