import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { isRecord } from "../../definitions/is-record"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { TooManyMessagesError } from "../../modules/storefront-studio/domain/errors"
import type { NewFormMessage } from "../../modules/storefront-studio/domain/form-messages"

/** Stores a message that was checked, unless its form is at its limit. Returns its id. */
export const addFormMessageStep = createStep(
  "add-form-message",
  async (message: NewFormMessage, { container }) => {
    const id = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .createFormMessage(message)
      .catch((error: unknown) => {
        throw error instanceof TooManyMessagesError
          ? error
          : withoutTexts(error)
      })
    return new StepResponse(id, id)
  },
  async (id, { container }) => {
    if (id) {
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .deleteFormMessage(id)
    }
  }
)

/**
 * The database's error has the whole query in its message, with what the visitor
 * wrote, and Medusa logs it. Only the database's code for it is left.
 */
function withoutTexts(error: unknown): MedusaError {
  const code =
    isRecord(error) && typeof error.code === "string" ? error.code : "unknown"
  return new MedusaError(
    MedusaError.Types.DB_ERROR,
    `A message to a contact form could not be stored. The error's code is "${code}".`
  )
}
