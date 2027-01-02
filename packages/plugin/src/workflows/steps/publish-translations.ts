import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { PreviousLive } from "../../modules/storefront-studio/domain/live"
import type { TextChange } from "../../modules/storefront-studio/domain/texts"
import {
  messageOf,
  undoLiveChange,
  writePublishedTexts,
} from "./medusa-texts"

/**
 * Writes the translations of a published entry to Medusa. The compensation puts
 * back the earlier ones together with the live rows, under one lock: what is
 * right in Medusa depends on whether the page can go back.
 */
export const publishTranslationsStep = createStep(
  "publish-translations",
  async (previous: PreviousLive, { container }) => {
    let changes: TextChange[] = []
    try {
      const written = await writePublishedTexts(container, previous, (all) => {
        changes = all
      })
      return new StepResponse(null, written)
    } catch (error) {
      if (changes.length === 0) {
        throw error
      }
      // Some can have been written. A step that only throws is not compensated.
      return StepResponse.permanentFailure(messageOf(error), {
        previous,
        changes,
      })
    }
  },
  async (written, { container }) => {
    if (written) {
      await undoLiveChange(container, written)
    }
  }
)
