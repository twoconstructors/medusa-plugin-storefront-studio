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
  const { order, offset, limit, fields, ...filters } =
    req.validatedQuery as AdminListFormMessages
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const page = { order, skip: offset, take: limit }
  if (fields === "id") {
    const [ids, count] = await service.listAndCountFormMessageIds(filters, page)
    res.json({
      form_messages: ids.map((id) => ({ id })),
      count,
      offset,
      limit,
    })
    return
  }
  const [form_messages, count] = await service.listAndCountFormMessages(
    filters,
    page
  )
  const keep_days = await service.getFormKeepDays()
  res.json({ form_messages, count, offset, limit, keep_days })
}
