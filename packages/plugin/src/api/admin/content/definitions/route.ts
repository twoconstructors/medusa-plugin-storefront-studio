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
  res.json({
    content_types: [...contentTypes.values()].map(describeContentType),
    block_types: [...blockTypes.values()].map(describeBlock),
    menu_places: await req.scope
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .getMenuPlaces(),
  })
}
