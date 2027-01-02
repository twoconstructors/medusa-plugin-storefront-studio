import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { storefrontStudioDeleteEntryWorkflow } from "../../../../../workflows/delete-entry"
import { storefrontStudioSaveDraftWorkflow } from "../../../../../workflows/save-draft"
import { toAdminEntry } from "../../../../utils/admin-entry"
import { sendOwnErrors } from "../../../../utils/own-errors"
import { userIdOf } from "../../../../utils/saved-by"
import type { AdminSaveDraft } from "../validators"

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const entry = await toAdminEntry(
    req.scope,
    await service.retrieveEntry(req.params.id!)
  )
  res.json({ entry })
}

export async function POST(
  req: AuthenticatedMedusaRequest<AdminSaveDraft>,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioSaveDraftWorkflow(req.scope).run({
      input: {
        ...req.validatedBody,
        id: req.params.id!,
        user_id: userIdOf(req),
      },
    })
    const entry = await toAdminEntry(req.scope, result.entry)
    res.json({ entry, warnings: result.warnings })
  })
}

export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioDeleteEntryWorkflow(
      req.scope
    ).run({
      input: { id: req.params.id! },
    })
    res.json({ id: result.id, object: "entry", deleted: true })
  })
}
