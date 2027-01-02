import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioRestoreVersionWorkflow } from "../../../../../../../../workflows/restore-version"
import { toAdminEntry } from "../../../../../../../utils/admin-entry"
import { sendOwnErrors } from "../../../../../../../utils/own-errors"
import { userIdOf } from "../../../../../../../utils/saved-by"
import type { AdminChangeRevision } from "../../../../validators"

export async function POST(
  req: AuthenticatedMedusaRequest<AdminChangeRevision>,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioRestoreVersionWorkflow(
      req.scope
    ).run({
      input: {
        id: req.params.id!,
        number: Number(req.params.number),
        revision: req.validatedBody.revision,
        user_id: userIdOf(req),
      },
    })
    const entry = await toAdminEntry(req.scope, result.entry)
    res.json({ entry, warnings: result.warnings })
  })
}
