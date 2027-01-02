import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioDeleteFormMessagesWorkflow } from "../../../../../workflows/delete-form-messages"
import type { AdminBatchDelete } from "../../../../utils/batch-delete"

export async function POST(
  req: AuthenticatedMedusaRequest<AdminBatchDelete>,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioDeleteFormMessagesWorkflow(
    req.scope
  ).run({ input: { ids: req.validatedBody.delete } })
  res.json({
    deleted: { ids: result.ids, object: "form_message", deleted: true },
  })
}
