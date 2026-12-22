import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioDuplicateEntryWorkflow } from "../../../../../../workflows/duplicate-entry"
import { userIdOf, withSavers } from "../../../../../utils/saved-by"

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioDuplicateEntryWorkflow(
    req.scope
  ).run({
    input: { id: req.params.id, user_id: userIdOf(req) },
  })
  const [entry] = await withSavers(req.scope, [result.entry])
  res.json({ entry })
}
