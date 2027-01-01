import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  isAddressed,
  linkReferences,
  type ContentError,
  type LinkReference,
  type StoredContent,
  type RecordKind,
} from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { inUsedLanguages } from "./locale-warnings"
import { existingCollections, existingProducts } from "./unknown-products"

/** In one answer, as for products. */
const MAX_LISTED = 1000

/**
 * A warning at each link whose target does not exist, but only at the first
 * `MAX_LISTED`. One that is only hidden from visitors exists.
 */
export async function unknownTargets(
  container: MedusaContainer,
  type: string,
  content: StoredContent
): Promise<ContentError[]> {
  return toErrors(await findUnknown(container, type, content))
}

/** The ones that a publish refuses, as for images. */
export async function unknownTargetsToPublish(
  container: MedusaContainer,
  type: string,
  content: StoredContent
): Promise<ContentError[]> {
  return toErrors(
    await inUsedLanguages(container, await findUnknown(container, type, content))
  )
}

async function findUnknown(
  container: MedusaContainer,
  type: string,
  content: StoredContent
): Promise<LinkReference[]> {
  const named = linkReferences(type, content)
  const idsOf = (kind: RecordKind) => [
    ...new Set(named.flatMap((link) => (link.kind === kind ? link.id : []))),
  ]
  const known: Record<RecordKind, Set<string>> = {
    product: await existingProducts(container, idsOf("product")),
    collection: await existingCollections(container, idsOf("collection")),
    category: await existingCategories(container, idsOf("category")),
  }
  const entries = await existingEntries(
    container,
    named.flatMap(({ kind, id }) => (isAddressed(kind) ? id : []))
  )
  const isKnown = ({ kind, id }: LinkReference) =>
    Object.keys(known).includes(kind)
      ? known[kind as RecordKind].has(id)
      : isAddressed(kind) && entries.get(id) === kind
  return named.filter((link) => !isKnown(link))
}

/** Those that have a code of their own. */
const CODES = new Map<string, ContentError["code"]>([
  ["page", "unknown_page"],
  ["product", "unknown_product"],
  ["collection", "unknown_collection"],
  ["category", "unknown_category"],
])

const toErrors = (links: LinkReference[]): ContentError[] =>
  links.slice(0, MAX_LISTED).map(({ kind, id, path }) => ({
    path,
    code: CODES.get(kind) ?? "unknown_entry",
    message: `There is no ${kind} with the id "${id}".`,
  }))

/** The types of those that exist, by their ids. */
async function existingEntries(
  container: MedusaContainer,
  ids: string[]
): Promise<Map<string, string>> {
  const entries =
    ids.length === 0
      ? []
      : await container
          .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
          .findEntryTypes(ids)
  return new Map(entries.map(({ id, type }) => [id, type]))
}

async function existingCategories(
  container: MedusaContainer,
  ids: string[]
): Promise<Set<string>> {
  const categories =
    ids.length === 0
      ? []
      : await container
          .resolve(Modules.PRODUCT)
          .listProductCategories(
            { id: ids },
            { select: ["id"], take: ids.length }
          )
  return new Set(categories.map(({ id }) => id))
}
