import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioRemovePlacementWorkflow } from "../../../../../workflows/remove-placement"

export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioRemovePlacementWorkflow(
    req.scope
  ).run({
    input: { id: req.params.id! },
  })
  res.json({ id: result.id, object: "placement", deleted: true })
}
