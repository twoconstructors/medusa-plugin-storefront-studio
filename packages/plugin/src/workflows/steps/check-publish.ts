import type { MedusaContainer } from "@medusajs/framework/types"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  checkForPublish,
  type ContentError,
  type DraftContent,
} from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type {
  Draft,
  EntryWith,
} from "../../modules/storefront-studio/domain/entries"
import {
  InvalidContentError,
  RevisionConflictError,
} from "../../modules/storefront-studio/domain/errors"
import { checkPlacements } from "../../modules/storefront-studio/domain/placements"
import { checkTimes } from "../../modules/storefront-studio/domain/schedule"
import { completeContent } from "./complete-content"
import { contentTypeOf } from "./content-type-of"
import { findUnsettledEdits } from "./medusa-texts"
import { unknownChannels } from "./unknown-channels"
import { unknownImagesToPublish } from "./unknown-images"
import { unknownProducts } from "./unknown-products"
import { unknownTargetsToPublish } from "./unknown-targets"

/**
 * Checks everything a live entry needs and reports all problems at once. The
 * revision comes first: the problems of a draft that the caller has not seen
 * would not help. The publish itself checks it, the addresses and the placements
 * again, under locks, and the step that writes the translations looks again for
 * edits made in Medusa. The images are not checked again: nobody can delete one
 * while the draft names it, or what is scheduled. Neither are products, collections
 * and the targets of links: they can be deleted at any time after the publish too.
 * Returns the content that goes live.
 */
export const checkPublishStep = createStep(
  "check-publish",
  async (
    {
      entry,
      revision,
      scheduled_id,
      today,
      ends_at,
    }: {
      entry: EntryWith<Draft>
      revision: number
      scheduled_id?: string
      today?: string
      ends_at?: Date | string | null
    },
    { container }
  ) => {
    if (scheduled_id !== undefined) {
      const scheduled = await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .retrieveScheduled(entry.id, scheduled_id)
      return new StepResponse(
        await checkToPublish(container, { ...entry, draft: scheduled }, today)
      )
    }
    if (entry.draft.revision !== revision) {
      throw new RevisionConflictError(entry.draft, "published")
    }
    return new StepResponse(
      await checkToPublish(container, entry, today, checkTimes({ ends_at }))
    )
  }
)

/**
 * The same for any content, which `entry` has as its draft. `found` has the problems
 * that the caller knows of already.
 */
export async function checkToPublish(
  container: MedusaContainer,
  entry: EntryWith<Draft>,
  today = new Date().toISOString().slice(0, 10),
  found: ContentError[] = []
): Promise<DraftContent> {
  const { id, type, draft } = entry
  const { title, slug, sales_channel_ids, fields, translations, blocks } = draft
  const { content, errors } = checkForPublish(contentTypeOf(type), {
    title,
    slug,
    sales_channel_ids,
    fields,
    translations,
    blocks,
  })
  const storeErrors = [
    ...found,
    ...(await container
      .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
      .checkAddresses({ id, type, slug, sales_channel_ids, translations })),
    ...(await unknownChannels(container, sales_channel_ids)),
    ...(await unknownImagesToPublish(container, type, draft)),
    ...(await unknownProducts(container, type, draft)),
    ...(await unknownTargetsToPublish(container, type, draft)),
    ...checkPlacements(entry.placements, sales_channel_ids),
    ...(await findUnsettledEdits(container, entry)),
  ]
  if (!content || storeErrors.length > 0) {
    throw new InvalidContentError([...storeErrors, ...errors])
  }
  return await completeContent(container, entry, content, today)
}
