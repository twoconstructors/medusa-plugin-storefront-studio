import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  blockTypes,
  contentTypes,
  describeBlock,
  describeContentType,
} from "../../../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const paths = await service.getPaths()
  res.json({
    content_types: [...contentTypes.values()].map((type) =>
      describeContentType(type, paths)
    ),
    block_types: [...blockTypes.values()].map(describeBlock),
    menu_places: await service.getMenuPlaces(),
  })
}
