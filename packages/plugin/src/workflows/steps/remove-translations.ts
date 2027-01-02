import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { PreviousLive } from "../../modules/storefront-studio/domain/live"
import type { TextChange } from "../../modules/storefront-studio/domain/texts"
import {
  messageOf,
  removeUnpublishedTexts,
  undoLiveChange,
} from "./medusa-texts"

/**
 * Removes the translations of an unpublished entry from Medusa, also those that
 * were edited there. `null` stands for an entry that was not live.
 */
export const removeTranslationsStep = createStep(
  "remove-translations",
  async (previous: PreviousLive | null, { container }) => {
    if (!previous) {
      return new StepResponse(null, null)
    }
    let changes: TextChange[] = []
    try {
      await removeUnpublishedTexts(container, previous, (all) => {
        changes = all
      })
      return new StepResponse(null, { previous, changes })
    } catch (error) {
      if (changes.length === 0) {
        throw error
      }
      return StepResponse.permanentFailure(messageOf(error), {
        previous,
        changes,
      })
    }
  },
  async (removed, { container }) => {
    if (removed) {
      await undoLiveChange(container, removed)
    }
  }
)
