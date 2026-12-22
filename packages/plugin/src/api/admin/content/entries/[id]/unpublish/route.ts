import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioUnpublishEntryWorkflow } from "../../../../../../workflows/unpublish-entry"
import { withSavers } from "../../../../../utils/saved-by"

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioUnpublishEntryWorkflow(
    req.scope
  ).run({
    input: { id: req.params.id },
  })
  const [entry] = await withSavers(req.scope, [result.entry])
  res.json({ entry })
}
