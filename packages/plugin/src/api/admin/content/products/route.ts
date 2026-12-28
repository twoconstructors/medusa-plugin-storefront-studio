import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { raw } from "@medusajs/framework/mikro-orm/core"
import type { FilterableProductProps } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { entryStatuses } from "../../../../modules/storefront-studio/entries"
import { mayRead } from "../../../utils/may-read"
import { channelsOfProducts } from "../../../utils/product-visibility"
import { withSavers } from "../../../utils/saved-by"
import { storeLanguages } from "../../../utils/store-languages"
import type { AdminListProducts, DescriptionStatus } from "./validators"

/** Medusa's products, each with a summary of its description. */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListProducts>,
  res: MedusaResponse
): Promise<void> {
  const { q, id, status, order, offset, limit } =
    req.validatedQuery as AdminListProducts
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const conditions = [
    ...(id ? [{ id }] : []),
    ...(status ? await withStatus(service, status) : []),
  ]
  const direction = order.startsWith("-") ? "DESC" : "ASC"
  const [products, count] = await req.scope
    .resolve(Modules.PRODUCT)
    .listAndCountProducts(
      {
        // Medusa puts it into a pattern as it is.
        ...(q && { q: q.replace(/[\\%_]/g, "\\$&") }),
        ...(conditions.length > 0 && { $and: conditions }),
      },
      {
        select: [
          "id",
          "title",
          "handle",
          "description",
          "thumbnail",
          "status",
          "created_at",
        ],
        // The id keeps products that are equal in one order over all pages.
        order: { [order.replace("-", "")]: direction, id: direction },
        skip: offset,
        take: limit,
      }
    )

  const ids = products.map((product) => product.id)
  const { others } = await storeLanguages(req.scope)
  const entries = await withSavers(
    req.scope,
    await service.listRecordEntries("product", ids, others)
  )
  const entryByProduct = new Map(
    entries.map((entry) => [entry.product_id, entry])
  )
  // Medusa's own list leaves them out for a role that may not read them.
  const channels = mayRead(req, "sales_channel")
    ? await channelsOfProducts(req.scope, ids)
    : null
  res.json({
    products: products.map((product) => ({
      id: product.id,
      title: product.title,
      handle: product.handle,
      description: product.description,
      thumbnail: product.thumbnail,
      status: product.status,
      created_at: product.created_at,
      sales_channel_ids: channels && (channels.get(product.id) ?? []),
      entry: entryByProduct.get(product.id) ?? null,
    })),
    count,
    offset,
    limit,
  })
}

/**
 * The products whose description has one of the statuses. Only the plugin knows
 * them, so the Product Module gets their ids. With `none` it gets those to leave
 * out, because the plugin does not know a product without a description.
 */
async function withStatus(
  service: StorefrontStudioService,
  statuses: DescriptionStatus[]
): Promise<FilterableProductProps[]> {
  if (!statuses.includes("none")) {
    const wanted = entryStatuses.filter((status) => statuses.includes(status))
    const ids = await service.listRecordIds("product", wanted)
    return [{ id: { $in: asOneValue(ids) } }]
  }
  const unwanted = entryStatuses.filter((status) => !statuses.includes(status))
  if (unwanted.length === 0) {
    return []
  }
  const ids = await service.listRecordIds("product", unwanted)
  return [{ id: { $nin: asOneValue(ids) } }]
}

/**
 * A list for `$in` and `$nin` that is one value of the query. There can be tens of
 * thousands of ids, and MikroORM takes long to write each as a value of its own.
 */
function asOneValue(ids: string[]): string[] {
  return [
    raw("select jsonb_array_elements_text(?::jsonb)", [JSON.stringify(ids)]),
  ]
}
