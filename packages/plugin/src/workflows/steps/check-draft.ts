import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { checkDraft, type StoredContent } from "../../definitions"
import type { Draft } from "../../modules/storefront-studio/domain/entries"
import {
  InvalidContentError,
  RevisionConflictError,
} from "../../modules/storefront-studio/domain/errors"
import { contentTypeOf } from "./content-type-of"

type CheckDraftInput = {
  type: string
  content: unknown
  /**
   * What it is a change of, without which everything in it is new. What this has
   * already stays, although its definition is gone or has changed.
   */
  stored?: StoredContent
  /** The draft that it replaces, and the revision that the caller has seen. */
  based_on?: { draft: Draft; revision: number }
}

/**
 * Refuses content of the wrong shape, and returns it as it is stored. The revision
 * comes first: what may stay depends on the draft, and the problems beside another
 * one than the caller has seen would not help. The save itself checks it again,
 * under a lock.
 */
export const checkDraftStep = createStep(
  "check-draft",
  async ({ type, content: input, stored, based_on }: CheckDraftInput) => {
    if (based_on && based_on.draft.revision !== based_on.revision) {
      throw new RevisionConflictError(based_on.draft)
    }
    const { content, errors } = checkDraft(contentTypeOf(type), input, stored)
    if (!content) {
      throw new InvalidContentError(errors)
    }
    return new StepResponse(content)
  }
)
