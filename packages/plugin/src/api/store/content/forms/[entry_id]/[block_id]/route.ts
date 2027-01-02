import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { isRecord } from "../../../../../../definitions/is-record"
import {
  INVALID_FORM,
  type InvalidFormError,
} from "../../../../../../modules/storefront-studio/errors"
import { storefrontStudioSubmitFormWorkflow } from "../../../../../../workflows/submit-form"
import { isNestedTooDeeply } from "../../../../../utils/nesting"
import { channelsOf } from "../../../../../utils/store-channels"
import { languagesOf } from "../../../../../utils/store-languages"
import { notLive } from "../../../entries/store-entry"
import { findForm } from "../../find-form"
import type { StoreSubmitFormParams } from "../../validators"

/**
 * Takes a message from a contact form that is live. The answer has nothing of it,
 * and is the same for one that the trap caught.
 */
export async function POST(
  req: MedusaStoreRequest<unknown, StoreSubmitFormParams>,
  res: MedusaResponse
): Promise<void> {
  const channelIds = channelsOf(
    req,
    req.validatedQuery as StoreSubmitFormParams
  )
  const { entry_id, block_id } = req.params
  const { locale } = await languagesOf(req)
  const place = await findForm(
    req.scope,
    { entry_id, block_id },
    channelIds,
    locale
  )
  if (!place) {
    throw notLive()
  }

  const { website, ...fields } = isRecord(req.body) ? req.body : {}
  if (isFilled(website)) {
    // Never what is in it, which can be about a person after all.
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(
        `A message to the contact form "${block_id}" was not stored, because its trap field was filled in.`
      )
    res.json({ success: true })
    return
  }
  // It would not reach the check in the workflow.
  if (isNestedTooDeeply(fields)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The message is nested too deeply."
    )
  }
  try {
    await storefrontStudioSubmitFormWorkflow(req.scope).run({
      input: { place, fields },
    })
  } catch (error) {
    if (!isInvalidForm(error)) {
      throw error
    }
    // Medusa's handler would drop the errors.
    const { type, code, message, errors } = error
    res.status(400).json({ type, code, message, errors })
    return
  }
  res.json({ success: true })
}

/** People do not see the field, so they leave it empty. */
const isFilled = (value: unknown): boolean =>
  value !== undefined && value !== null && value !== ""

const isInvalidForm = (error: unknown): error is InvalidFormError =>
  isRecord(error) && error.code === INVALID_FORM
