import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { unpublishEntryWorkflow } from "../../../../../../workflows/unpublish-entry"
import { withSavers } from "../../../../../utils/saved-by"

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { result } = await unpublishEntryWorkflow(req.scope).run({
    input: { id: req.params.id },
  })
  const [entry] = await withSavers(req.scope, [result.entry])
  res.json({ entry })
}
