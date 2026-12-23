import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { deleteWithTexts } from "./medusa-texts"

/**
 * Has no compensation, because deleting is permanent: a workflow does what can
 * fail before this step. The entry's translations in Medusa go first, and come
 * back when the entry itself could not be deleted.
 */
export const deleteEntryStep = createStep(
  "delete-entry",
  async (id: string, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(
      await deleteWithTexts(container, id, (removeTexts) =>
        service.deleteEntry(id, removeTexts)
      )
    )
  }
)
