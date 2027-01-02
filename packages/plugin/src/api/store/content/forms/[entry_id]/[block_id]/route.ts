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
  TOO_MANY_MESSAGES,
  type InvalidFormError,
  type TooManyMessagesError,
} from "../../../../../../modules/storefront-studio/domain/errors"
import { storefrontStudioSubmitFormWorkflow } from "../../../../../../workflows/submit-form"
import { channelsOf } from "../../../../../utils/store-channels"
import { languagesOf } from "../../../../../utils/store-languages"
import { notLive } from "../../../entries/store-entry"
import { findForm } from "../../find-form"
import {
  StoreFormAdditionalData,
  type StoreSubmitFormParams,
} from "../../validators"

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
  const entry_id = req.params.entry_id!
  const block_id = req.params.block_id!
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

  const { website, additional_data, ...fields } = isRecord(req.body)
    ? req.body
    : {}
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
  // Not in a middleware, which would answer before the trap does.
  const checked = await StoreFormAdditionalData(
    req.additionalDataValidator
  ).safeParseAsync({ additional_data })
  if (!checked.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      checked.error.issues
        .map(({ path, message }) => `${path.join(".")}: ${message}`)
        .join("; ")
    )
  }
  try {
    await storefrontStudioSubmitFormWorkflow(req.scope).run({
      input: { place, fields, ...checked.data },
    })
  } catch (error) {
    if (isTooMany(error)) {
      req.scope
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(
          `A message to the contact form "${block_id}" was refused, because the form is at its limit for an hour.`
        )
      // Medusa has no type of error for this status.
      const { type, code, message } = error
      res.status(429).json({ type, code, message })
      return
    }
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

const isTooMany = (error: unknown): error is TooManyMessagesError =>
  isRecord(error) && error.code === TOO_MANY_MESSAGES

const isInvalidForm = (error: unknown): error is InvalidFormError =>
  isRecord(error) && error.code === INVALID_FORM
