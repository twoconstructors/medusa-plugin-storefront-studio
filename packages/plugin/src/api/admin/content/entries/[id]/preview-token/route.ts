import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../../modules/storefront-studio"
import {
  createPreviewToken,
  previewKeyOf,
} from "../../../../../utils/preview-token"
import type { AdminCreatePreviewToken } from "../../validators"

export async function POST(
  req: AuthenticatedMedusaRequest<AdminCreatePreviewToken>,
  res: MedusaResponse
): Promise<void> {
  const { id } = req.params
  const version = req.validatedBody.version ?? null
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  // Fails when there is no such entry or version.
  await (version === null
    ? service.retrieveEntry(id)
    : service.retrieveVersion(id, version))
  res.json(createPreviewToken(previewKeyOf(req.scope), { entry_id: id, version }))
}
