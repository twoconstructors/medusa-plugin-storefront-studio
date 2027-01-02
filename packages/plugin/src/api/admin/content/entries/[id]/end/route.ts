import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioChangeEndWorkflow } from "../../../../../../workflows/change-end"
import { toAdminEntry } from "../../../../../utils/admin-entry"
import { sendOwnErrors } from "../../../../../utils/own-errors"
import type { AdminChangeEnd } from "../../validators"

export async function POST(
  req: AuthenticatedMedusaRequest<AdminChangeEnd>,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioChangeEndWorkflow(req.scope).run({
      input: { id: req.params.id!, ends_at: req.validatedBody.ends_at },
    })
    const entry = await toAdminEntry(req.scope, result.entry)
    res.json({ entry })
  })
}
