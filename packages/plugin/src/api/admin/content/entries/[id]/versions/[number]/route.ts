import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../../../modules/storefront-studio"
import { withPublishers } from "../../../../../../utils/saved-by"

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const [version] = await withPublishers(req.scope, [
    await service.retrieveVersion(req.params.id!, Number(req.params.number)),
  ])
  res.json({ version })
}
