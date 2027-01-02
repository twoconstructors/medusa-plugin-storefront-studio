import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../../modules/storefront-studio"
import { withPublishers } from "../../../../../utils/saved-by"
import type { AdminListVersions } from "../../validators"

export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListVersions>,
  res: MedusaResponse
): Promise<void> {
  const { offset, limit } = req.validatedQuery as AdminListVersions
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const [versions, count] = await service.listAndCountVersions(req.params.id!, {
    skip: offset,
    take: limit,
  })
  res.json({
    versions: await withPublishers(req.scope, versions),
    count,
    offset,
    limit,
  })
}
