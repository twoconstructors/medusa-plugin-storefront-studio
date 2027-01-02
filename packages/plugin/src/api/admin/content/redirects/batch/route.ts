import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioDeleteRedirectsWorkflow } from "../../../../../workflows/delete-redirects"
import type { AdminBatchDelete } from "../../../../utils/batch-delete"

export async function POST(
  req: AuthenticatedMedusaRequest<AdminBatchDelete>,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioDeleteRedirectsWorkflow(
    req.scope
  ).run({ input: { ids: req.validatedBody.delete } })
  res.json({
    deleted: { ids: result.ids, object: "redirect", deleted: true },
  })
}
