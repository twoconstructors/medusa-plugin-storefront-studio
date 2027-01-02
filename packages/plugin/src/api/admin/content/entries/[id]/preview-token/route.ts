import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { contentTypes } from "../../../../../../definitions"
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
  const id = req.params.id!
  const version = req.validatedBody.version ?? null
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  // These fail when there is no such entry or version.
  const { type } = await service.retrieveEntry(id)
  if (version !== null) {
    await service.retrieveVersion(id, version)
  }
  // Every page of a storefront shows it, so there is no page to preview it on.
  if (contentTypes.get(type)?.role !== undefined) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Content of this type has no preview."
    )
  }
  res.json(createPreviewToken(previewKeyOf(req.scope), { entry_id: id, version }))
}
