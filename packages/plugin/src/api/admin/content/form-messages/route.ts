import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import type { AdminListFormMessages } from "./validators"

export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListFormMessages>,
  res: MedusaResponse
): Promise<void> {
  const { order, offset, limit, ...filters } =
    req.validatedQuery as AdminListFormMessages
  const { form_messages, count } = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .listFormMessages(filters, { order, offset, limit })
  res.json({ form_messages, count, offset, limit })
}
