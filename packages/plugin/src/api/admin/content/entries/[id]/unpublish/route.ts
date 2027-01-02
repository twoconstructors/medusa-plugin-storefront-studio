import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioUnpublishEntryWorkflow } from "../../../../../../workflows/unpublish-entry"
import { toAdminEntry } from "../../../../../utils/admin-entry"
import { sendOwnErrors } from "../../../../../utils/own-errors"

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioUnpublishEntryWorkflow(
      req.scope
    ).run({
      input: { id: req.params.id! },
    })
    const entry = await toAdminEntry(req.scope, result.entry)
    res.json({ entry })
  })
}
