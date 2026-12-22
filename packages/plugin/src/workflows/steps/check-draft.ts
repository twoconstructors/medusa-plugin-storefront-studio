import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { checkDraft } from "../../definitions"
import { InvalidContentError } from "../../modules/storefront-studio/errors"
import { contentTypeOf } from "./content-type-of"

/** Refuses content of the wrong shape, and returns it as it is stored. */
export const checkDraftStep = createStep(
  "check-draft",
  async (input: { type: string; content: unknown }) => {
    const { content, errors } = checkDraft(
      contentTypeOf(input.type),
      input.content
    )
    if (!content) {
      throw new InvalidContentError(errors)
    }
    return new StepResponse(content)
  }
)
