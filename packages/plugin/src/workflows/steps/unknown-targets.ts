import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  linkReferences,
  type ContentError,
  type LinkReference,
  type StoredContent,
  type TargetKind,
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
  const idsOf = (kind: TargetKind) => [
    ...new Set(named.flatMap((link) => (link.kind === kind ? link.id : []))),
  ]
  const known: Record<TargetKind, Set<string>> = {
    page: await existingPages(container, idsOf("page")),
    product: await existingProducts(container, idsOf("product")),
    collection: await existingCollections(container, idsOf("collection")),
    category: await existingCategories(container, idsOf("category")),
  }
  return named.filter(({ kind, id }) => !known[kind].has(id))
}

const toErrors = (links: LinkReference[]): ContentError[] =>
  links.slice(0, MAX_LISTED).map(({ kind, id, path }) => ({
    path,
    code: `unknown_${kind}`,
    message: `There is no ${kind} with the id "${id}".`,
  }))

async function existingPages(
  container: MedusaContainer,
  ids: string[]
): Promise<Set<string>> {
  return new Set(
    ids.length === 0
      ? []
      : await container
          .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
          .findPageIds(ids)
  )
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
