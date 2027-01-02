import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { storefrontStudioSetPlacementWorkflow } from "../../../../workflows/set-placement"
import type { AdminListPlacements, AdminSetPlacement } from "./validators"

export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListPlacements>,
  res: MedusaResponse
): Promise<void> {
  const { offset, limit } = req.validatedQuery as AdminListPlacements
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const [placements, count] = await service.listAndCountPlacements({
    skip: offset,
    take: limit,
  })
  res.json({ placements, count, offset, limit })
}

export async function POST(
  req: AuthenticatedMedusaRequest<AdminSetPlacement>,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioSetPlacementWorkflow(req.scope).run({
    input: req.validatedBody,
  })
  res.json({ placement: result.placement })
}
