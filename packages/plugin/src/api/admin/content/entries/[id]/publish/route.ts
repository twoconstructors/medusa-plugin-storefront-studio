import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioPublishEntryWorkflow } from "../../../../../../workflows/publish-entry"
import { toAdminEntry } from "../../../../../utils/admin-entry"
import { sendOwnErrors } from "../../../../../utils/own-errors"
import { userIdOf } from "../../../../../utils/saved-by"
import type { AdminChangeRevision } from "../../validators"

export async function POST(
  req: AuthenticatedMedusaRequest<AdminChangeRevision>,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioPublishEntryWorkflow(
      req.scope
    ).run({
      input: {
        id: req.params.id,
        revision: req.validatedBody.revision,
        user_id: userIdOf(req),
      },
    })
    const entry = await toAdminEntry(req.scope, result.entry)
    res.json({ entry })
  })
}
