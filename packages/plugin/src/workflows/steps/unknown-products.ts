import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  productReferences,
  type ContentError,
  type ProductReference,
  type StoredContent,
} from "../../definitions"

type Kind = ProductReference["kind"]

const CODES = {
  products: { code: "unknown_product", name: "product" },
  collection: { code: "unknown_collection", name: "collection" },
} as const

/**
 * An error for each product and collection that does not exist in Medusa, at the
 * field that names it. One that is a draft, or in another sales channel, exists.
 */
export async function unknownProducts(
  container: MedusaContainer,
  type: string,
  content: StoredContent
): Promise<ContentError[]> {
  const named = productReferences(type, content)
  const idsOf = (kind: Kind) => [
    ...new Set(
      named.flatMap((reference) => (reference.kind === kind ? reference.ids : []))
    ),
  ]
  const known: Record<Kind, Set<string>> = {
    products: await existingProducts(container, idsOf("products")),
    collection: await existingCollections(container, idsOf("collection")),
  }
  return named.flatMap(({ kind, ids, path }) =>
    ids
      .filter((id) => !known[kind].has(id))
      .map((id) => ({
        path,
        code: CODES[kind].code,
        message: `There is no ${CODES[kind].name} with the id "${id}".`,
      }))
  )
}

async function existingProducts(
  container: MedusaContainer,
  ids: string[]
): Promise<Set<string>> {
  const products =
    ids.length === 0
      ? []
      : await container
          .resolve(Modules.PRODUCT)
          .listProducts({ id: ids }, { select: ["id"], take: ids.length })
  return new Set(products.map(({ id }) => id))
}

async function existingCollections(
  container: MedusaContainer,
  ids: string[]
): Promise<Set<string>> {
  const collections =
    ids.length === 0
      ? []
      : await container
          .resolve(Modules.PRODUCT)
          .listProductCollections(
            { id: ids },
            { select: ["id"], take: ids.length }
          )
  return new Set(collections.map(({ id }) => id))
}
