import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { checkForPublish } from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type {
  Draft,
  EntryWith,
} from "../../modules/storefront-studio/entries"
import {
  InvalidContentError,
  RevisionConflictError,
} from "../../modules/storefront-studio/errors"
import { contentTypeOf } from "./content-type-of"

/**
 * Checks everything a live entry needs and reports all problems at once. The
 * revision comes first: the problems of a draft that the caller has not seen
 * would not help. The publish itself checks it and the slug again, under locks.
 */
export const checkPublishStep = createStep(
  "check-publish",
  async (
    { entry, revision }: { entry: EntryWith<Draft>; revision: number },
    { container }
  ) => {
    const { id, type, draft } = entry
    if (draft.revision !== revision) {
      throw new RevisionConflictError(draft, "published")
    }
    const { title, slug, fields, blocks } = draft
    const { content, errors } = checkForPublish(contentTypeOf(type), {
      title,
      slug,
      fields,
      blocks,
    })
    const slugErrors = await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .checkSlug({ id, type, slug })
    if (!content || slugErrors.length > 0) {
      throw new InvalidContentError([...slugErrors, ...errors])
    }
    return new StepResponse(content)
  }
)
