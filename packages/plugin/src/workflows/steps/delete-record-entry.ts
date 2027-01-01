import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { DescribedRecord } from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { deleteEntryOfGone } from "./delete-entry-of-gone"
import { isThere } from "./existing-records"

/**
 * Deletes the entry that describes a record which is gone, and returns what an event
 * has of it. `null` when there is none, or when the record is there. Has no
 * compensation, because deleting is permanent.
 */
export const deleteRecordEntryStep = createStep(
  "delete-record-entry",
  async (record: DescribedRecord, { container }) => {
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse(
      await deleteEntryOfGone(container, {
        // The type of these entries has the name of the kind.
        find: async () =>
          await service.findRecordEntryId(record.kind, record.id),
        isThere: async () => await isThere(container, record),
      })
    )
  }
)
