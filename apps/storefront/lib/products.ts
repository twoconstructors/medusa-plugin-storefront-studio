import type { HttpTypes } from "@medusajs/types"
import type { ProductGridFields } from "medusa-storefront-studio-react"
import { cache } from "react"
import { medusa } from "./medusa"
import { versionsAt } from "./versions"

type Price = { calculated_amount: number | null; currency_code: string | null }

export type Product = {
  id: string
  title: string
  handle: string
  /** Medusa's own, which is plain text. */
  description: string | null
  thumbnail: string | null
  variants?: { calculated_price?: Price | null }[] | null
}

/** What Medusa's list of products is narrowed by. */
type Filter = HttpTypes.StoreProductListParams

const FIELDS = "id,title,handle,description,thumbnail"

/*
 * A `locale` below is one that the store has, or `""` for the original. Medusa
 * gives the original of each text that is not translated.
 */

/** `null` when visitors cannot see it. */
export const getProduct = (handle: string, locale: string) =>
  findProduct({ handle }, locale)

/**
 * The product of a preview. `null` for one that visitors cannot see yet. Never
 * throws, so that the page stays connected to the editor.
 */
export async function getPreviewProduct(
  id: string,
  locale: string
): Promise<Product | null> {
  try {
    return await findProduct({ id }, locale)
  } catch (error) {
    console.error("The product of a preview could not be loaded", error)
    return null
  }
}

const findProduct = async (filter: Filter, locale: string) =>
  (await listProducts(filter, 1, locale)).at(0) ?? null

/**
 * The products to show in a grid. Medusa returns only those that are published in
 * this storefront's sales channel, so there can be fewer than were chosen. Never
 * throws: without its products, a page is still worth showing.
 */
export async function getProducts(
  { source, products, collection, limit }: ProductGridFields,
  locale: string
): Promise<Product[]> {
  const chosen = products.map(({ id }) => id)
  try {
    if (source === "collection") {
      return collection
        ? await listProducts(
            { collection_id: collection.id },
            limit,
            locale
          )
        : []
    }
    const found = await listProducts({ id: chosen }, chosen.length, locale)
    const byId = new Map(found.map((product) => [product.id, product]))
    return chosen
      .flatMap((id) => byId.get(id) ?? [])
      .slice(0, limit)
  } catch (error) {
    console.error("The products of a grid could not be loaded", error)
    return []
  }
}

/** In a real storefront, the visitor gets to the others too. */
const ON_A_PAGE = 24

/**
 * The first products of a collection or a category. Never throws, as above. Those
 * of the categories below it are not in the answer.
 */
export async function getProductsIn(
  kind: "collection" | "category",
  id: string,
  locale: string
): Promise<Product[]> {
  try {
    return await listProducts({ [`${kind}_id`]: id }, ON_A_PAGE, locale)
  } catch (error) {
    console.error(`The products of a ${kind} could not be loaded`, error)
    return []
  }
}

async function listProducts(
  filter: Filter,
  limit: number,
  locale: string
): Promise<Product[]> {
  if (limit === 0) {
    return []
  }
  const region = await getRegion()
  const { products } = await medusa().store.product.list({
    ...filter,
    limit,
    fields: region ? `${FIELDS},*variants.calculated_price` : FIELDS,
    ...(region && { region_id: region }),
    ...(locale && { locale }),
  })
  return products
}

/** Its page in each language of the store. */
export const productVersions = ({ handle }: Product, locale: string) =>
  versionsAt(`/products/${encodeURIComponent(handle)}`, locale)

/** The lowest price of its variants, or `null` when none has one. */
export function priceOf({ variants }: Product): string | null {
  const [lowest] = (variants ?? [])
    .flatMap(({ calculated_price: price }) =>
      price?.currency_code && price.calculated_amount !== null
        ? { amount: price.calculated_amount, currency: price.currency_code }
        : []
    )
    .sort((a, b) => a.amount - b.amount)
  return lowest
    ? new Intl.NumberFormat("en", {
        style: "currency",
        currency: lowest.currency,
      }).format(lowest.amount)
    : null
}

/**
 * The store's first region, which prices are shown for. A real storefront lets
 * its visitor choose one. Asked once for each request.
 */
const getRegion = cache(async (): Promise<string | undefined> => {
  const { regions } = await medusa().store.region.list({
    limit: 1,
    order: "created_at",
  })
  return regions[0]?.id
})
