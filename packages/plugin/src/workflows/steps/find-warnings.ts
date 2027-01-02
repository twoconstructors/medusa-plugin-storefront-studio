import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { checkDraft, NO_CHANNEL } from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import type { Draft, EntryWith } from "../../modules/storefront-studio/domain/entries"
import { contentTypeOf } from "./content-type-of"
import { hiddenAddresses } from "./hidden-addresses"
import { localeWarnings } from "./locale-warnings"
import { unknownChannels } from "./unknown-channels"
import { unknownImages } from "./unknown-images"
import { unknownProducts } from "./unknown-products"
import { unknownTargets } from "./unknown-targets"

/**
 * Warns about what a draft may have and a publish refuses: an address that is in
 * use, channels that are missing or do not exist, and images, products,
 * collections and targets of links that do not exist. Also about languages that the store does not have,
 * and addresses that the storefront has for something else, which a publish accepts, and about what the draft keeps although its definition
 * is gone or has changed. A publish leaves out a field that is gone, and refuses
 * the rest of that.
 */
export const findWarningsStep = createStep(
  "find-warnings",
  async ({ id, type, draft }: EntryWith<Draft>, { container }) => {
    const { title, slug, sales_channel_ids, fields, translations, blocks } =
      draft
    const content = {
      title,
      slug,
      sales_channel_ids,
      fields,
      translations,
      blocks,
    }
    const service = container.resolve<StorefrontStudioService>(
      STOREFRONT_STUDIO_MODULE
    )
    return new StepResponse([
      // Before one that is in use, which matters more: an editor sees the last.
      ...(await hiddenAddresses(container, type, draft)),
      ...(await service.checkAddresses({
        id,
        type,
        slug,
        sales_channel_ids,
        translations,
      })),
      ...(sales_channel_ids?.length === 0 ? [NO_CHANNEL] : []),
      ...(await unknownChannels(container, sales_channel_ids)),
      ...(await unknownImages(container, type, draft)),
      ...(await unknownProducts(container, type, draft)),
      ...(await unknownTargets(container, type, draft)),
      ...(await localeWarnings(container, draft)),
      // The draft was saved like this, so all that is wrong with it is kept.
      ...checkDraft(contentTypeOf(type), content, content).warnings,
    ])
  }
)
