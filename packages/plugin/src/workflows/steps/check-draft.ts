import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { checkDraft, contentTypes } from "../../definitions"
import { InvalidContentError } from "../../modules/storefront-studio/errors"

/** Refuses content of the wrong shape, and returns it as it is stored. */
export const checkDraftStep = createStep(
  "check-draft",
  async (input: { type: string; content: unknown }) => {
    const type = contentTypes.get(input.type)
    if (!type) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `There is no content type "${input.type}".`
      )
    }
    const { content, errors } = checkDraft(type, input.content)
    if (!content) {
      throw new InvalidContentError(errors)
    }
    return new StepResponse(content)
  }
)
