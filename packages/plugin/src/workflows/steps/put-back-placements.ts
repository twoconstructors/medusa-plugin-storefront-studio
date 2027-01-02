import type { MedusaContainer } from "@medusajs/framework/types"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Placement } from "../../modules/storefront-studio/domain/placements"

/** The compensation of a step that removed placements. */
export async function putBackPlacements(
  removed: Placement[] | undefined,
  { container }: { container: MedusaContainer }
): Promise<void> {
  const service = container.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  for (const placement of removed ?? []) {
    const { role, sales_channel_id } = placement
    await service.undoPlacementChange({
      role,
      sales_channel_id,
      changed_at: null,
      placement,
    })
  }
}
