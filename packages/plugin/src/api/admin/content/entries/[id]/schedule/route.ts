import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { storefrontStudioCancelScheduleWorkflow } from "../../../../../../workflows/cancel-schedule"
import { storefrontStudioScheduleEntryWorkflow } from "../../../../../../workflows/schedule-entry"
import { toAdminEntry } from "../../../../../utils/admin-entry"
import { sendOwnErrors } from "../../../../../utils/own-errors"
import { userIdOf } from "../../../../../utils/saved-by"
import type { AdminScheduleEntry } from "../../validators"

export async function POST(
  req: AuthenticatedMedusaRequest<AdminScheduleEntry>,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioScheduleEntryWorkflow(
      req.scope
    ).run({
      input: {
        ...req.validatedBody,
        id: req.params.id!,
        user_id: userIdOf(req),
      },
    })
    const entry = await toAdminEntry(req.scope, result.entry)
    res.json({ entry })
  })
}

export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioCancelScheduleWorkflow(
    req.scope
  ).run({
    input: { id: req.params.id! },
  })
  res.json({
    id: result.scheduled_id,
    object: "schedule",
    deleted: true,
    parent: await toAdminEntry(req.scope, result.entry),
  })
}
