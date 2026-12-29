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
  return (await visibleProducts(scope, [productId], channelIds)).length > 0
}

/** The ones of these products that visitors of the channels can see now. */
export async function visibleProducts(
  scope: Scope,
  productIds: string[],
  channelIds: string[]
): Promise<Pick<FoundProduct, "id" | "title" | "handle">[]> {
  const products = await findProducts(scope, productIds)
  return products.filter(
    (product) =>
      product.status === ProductStatus.PUBLISHED && shares(product, channelIds)
  )
}

/** What decides that for each of these products that exist. */
export async function describeProducts(
  scope: Scope,
  productIds: string[]
): Promise<
  (Pick<FoundProduct, "id" | "title" | "handle"> & {
    isPublished: boolean
    channelIds: string[]
  })[]
> {
  const products = await findProducts(scope, productIds)
  return products.map((product) => ({
    id: product.id,
    title: product.title,
    handle: product.handle,
    isPublished: product.status === ProductStatus.PUBLISHED,
    channelIds: channelIdsOf(product).sort(),
  }))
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

/** The sales channels that each of these products is in now, by its id. */
export async function channelsOfProducts(
  scope: Scope,
  productIds: string[]
): Promise<Map<string, string[]>> {
  const products = await findProducts(scope, productIds)
  return new Map(
    products.map((product) => [product.id, channelIdsOf(product).sort()])
  )
}

type FoundProduct = {
  id: string
  title: string
  handle: string
  status: string
  /** Missing for a product that is in no channel. */
  sales_channels_link?: ({ sales_channel_id: string } | null)[] | null
}

async function findProduct(
  scope: Scope,
  id: string
): Promise<FoundProduct | undefined> {
  const [product] = await findProducts(scope, [id])
  return product
}

async function findProducts(
  scope: Scope,
  ids: string[]
): Promise<FoundProduct[]> {
  if (ids.length === 0) {
    return []
  }
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "handle",
      "status",
      "sales_channels_link.sales_channel_id",
    ],
    filters: { id: ids },
  })
  return data as FoundProduct[]
}

function shares(product: FoundProduct, channelIds: string[]): boolean {
  return channelIdsOf(product).some((id) => channelIds.includes(id))
}

function channelIdsOf({ sales_channels_link }: FoundProduct): string[] {
  return (sales_channels_link ?? []).flatMap(
    (link) => link?.sales_channel_id ?? []
  )
}
