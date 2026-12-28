import type { MedusaStoreRequest } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  ProductStatus,
} from "@medusajs/framework/utils"

type Scope = MedusaStoreRequest["scope"]

/**
 * Whether visitors of these sales channels can see the product now, as Medusa's
 * own store routes decide it: it is published, and in one of the channels.
 */
export async function isVisible(
  scope: Scope,
  productId: string,
  channelIds: string[]
): Promise<boolean> {
  const product = await findProduct(scope, productId)
  return product?.status === ProductStatus.PUBLISHED && shares(product, channelIds)
}

/** Whether the product exists and is in one of the channels, whatever its status. */
export async function isInChannels(
  scope: Scope,
  productId: string,
  channelIds: string[]
): Promise<boolean> {
  const product = await findProduct(scope, productId)
  return product !== undefined && shares(product, channelIds)
}

type FoundProduct = {
  status: string
  /** Missing for a product that is in no channel. */
  sales_channels_link?: ({ sales_channel_id: string } | null)[] | null
}

async function findProduct(
  scope: Scope,
  id: string
): Promise<FoundProduct | undefined> {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: ["status", "sales_channels_link.sales_channel_id"],
    filters: { id },
  })
  return data[0] as FoundProduct | undefined
}

function shares(
  { sales_channels_link }: FoundProduct,
  channelIds: string[]
): boolean {
  return (sales_channels_link ?? []).some(
    (link) => link !== null && channelIds.includes(link.sales_channel_id)
  )
}
