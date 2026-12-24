import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { storefrontStudioCreateEntryWorkflow } from "../../../../workflows/create-entry"
import { toAdminEntry } from "../../../utils/admin-entry"
import { sendOwnErrors } from "../../../utils/own-errors"
import { userIdOf, withSavers } from "../../../utils/saved-by"
import type { AdminCreateEntry, AdminListEntries } from "./validators"

export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListEntries>,
  res: MedusaResponse
): Promise<void> {
  const { order, offset, limit, ...filters } =
    req.validatedQuery as AdminListEntries
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const { entries, count } = await service.listEntries(filters, {
    order,
    offset,
    limit,
  })
  res.json({
    entries: await withSavers(req.scope, entries),
    count,
    offset,
    limit,
  })
}

export async function POST(
  req: AuthenticatedMedusaRequest<AdminCreateEntry>,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioCreateEntryWorkflow(
      req.scope
    ).run({
      input: { ...req.validatedBody, user_id: userIdOf(req) },
    })
    const entry = await toAdminEntry(req.scope, result.entry)
    res.json({ entry, warnings: result.warnings })
  })
}
