import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { blockTypesOf, contentTypes } from "../../../../definitions"
import { contactFormBlock } from "../../../../definitions/blocks/contact-form"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import type { FormPlace } from "../../../../modules/storefront-studio/form-messages"
import {
  isShownIn,
  liveChannelIds,
} from "../../../../modules/storefront-studio/live"
import {
  channelsOfProducts,
  isVisible,
} from "../../../utils/product-visibility"

/**
 * The form that a visitor of these channels sees now, in this language of the store
 * or, with `null`, in the original. `undefined` when they cannot see it.
 */
export async function findForm(
  scope: MedusaStoreRequest["scope"],
  { entry_id, block_id }: { entry_id: string; block_id: string },
  channelIds: string[],
  locale: string | null
): Promise<FormPlace | undefined> {
  const entry = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findLiveEntryById(entry_id, channelIds, locale)
  const block = entry?.rows[contactFormBlock.model]?.find(
    ({ id }) => id === block_id
  )
  if (
    !entry ||
    // Without its definition, the entry itself is not shown any more.
    !contentTypes.has(entry.type) ||
    // So are its blocks, when the type has none any more.
    !blockTypesOf(entry.type).has(contactFormBlock.type) ||
    !block ||
    !isShownIn(block, entry.locale)
  ) {
    return undefined
  }
  const { product_id } = entry
  if (product_id !== null && !(await isVisible(scope, product_id, channelIds))) {
    return undefined
  }
  return {
    entry_id,
    entry_type: entry.type,
    entry_title:
      product_id === null ? entry.title : await titleOf(scope, product_id),
    block_id,
    locale: entry.locale,
    sales_channel_id: onlyOne(
      channelIds,
      product_id === null
        ? liveChannelIds(entry)
        : (await channelsOfProducts(scope, [product_id])).get(product_id)
    ),
  }
}

/** An entry that describes a product has no title of its own. */
async function titleOf(
  scope: MedusaStoreRequest["scope"],
  productId: string
): Promise<string> {
  const [product] = await scope
    .resolve(Modules.PRODUCT)
    .listProducts({ id: [productId] }, { select: ["id", "title"] })
  return product?.title ?? ""
}

/**
 * The channel that the visitor must be in: the only one of the request, or the only
 * one of those that has the form. `null` when it could be several. `ofForm` is
 * `null` for all channels.
 */
function onlyOne(
  ofRequest: string[],
  ofForm: string[] | null | undefined
): string | null {
  const possible = ofRequest.filter((id) => !ofForm || ofForm.includes(id))
  return possible.length === 1 ? possible[0] : null
}
