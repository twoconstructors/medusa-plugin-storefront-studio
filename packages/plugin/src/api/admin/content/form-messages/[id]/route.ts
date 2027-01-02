import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { formMessageNotFound } from "../../../../../modules/storefront-studio/domain/form-messages"
import { storefrontStudioDeleteFormMessageWorkflow } from "../../../../../workflows/delete-form-message"

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const id = req.params.id!
  const form_message = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findFormMessage(id)
  if (!form_message) {
    throw formMessageNotFound(id)
  }
  res.json({ form_message })
}

export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioDeleteFormMessageWorkflow(
    req.scope
  ).run({ input: { id: req.params.id! } })
  res.json({ id: result.id, object: "form_message", deleted: true })
}
