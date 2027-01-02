import type { MedusaContainer } from "@medusajs/framework/types"
import {
  isAddressed,
  linkReferences,
  type ContentError,
  type LinkReference,
  type LinkTarget,
  type StoredContent,
  type RecordKind,
} from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { existingRecords } from "./existing-records"
import { inUsedLanguages } from "./locale-warnings"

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
    await inUsedLanguages(
      container,
      await findUnknown(container, type, content)
    )
  )
}

const findUnknown = (
  container: MedusaContainer,
  type: string,
  content: StoredContent
): Promise<LinkReference[]> =>
  targetsNotThere(container, linkReferences(type, content))

/** The ones of these targets that do not exist. */
export async function targetsNotThere<Target extends LinkTarget>(
  container: MedusaContainer,
  targets: Target[]
): Promise<Target[]> {
  const idsOf = (kind: RecordKind) => [
    ...new Set(
      targets.flatMap((target) => (target.kind === kind ? target.id : []))
    ),
  ]
  const known: Record<RecordKind, Set<string>> = {
    product: await existingRecords(container, "product", idsOf("product")),
    collection: await existingRecords(
      container,
      "collection",
      idsOf("collection")
    ),
    category: await existingRecords(container, "category", idsOf("category")),
  }
  const entries = await existingEntries(
    container,
    targets.flatMap(({ kind, id }) => (isAddressed(kind) ? id : []))
  )
  const isKnown = ({ kind, id }: LinkTarget) =>
    Object.keys(known).includes(kind)
      ? known[kind as RecordKind].has(id)
      : isAddressed(kind) && entries.get(id) === kind
  return targets.filter((target) => !isKnown(target))
}

/** Those that have a code of their own. */
const CODES = new Map<string, TargetCode>([
  ["page", "unknown_page"],
  ["product", "unknown_product"],
  ["collection", "unknown_collection"],
  ["category", "unknown_category"],
])

/** What is wrong with a target that does not exist. */
export const unknownTarget = ({ kind, id }: LinkTarget) => ({
  code: CODES.get(kind) ?? ("unknown_entry" as const),
  message: `There is no ${kind} with the id "${id}".`,
})

type TargetCode =
  | "unknown_category"
  | "unknown_collection"
  | "unknown_entry"
  | "unknown_page"
  | "unknown_product"

const toErrors = (links: LinkReference[]): ContentError[] =>
  links.slice(0, MAX_LISTED).map((link) => ({
    path: link.path,
    ...unknownTarget(link),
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
          .listEntryTypes(ids)
  return new Map(entries.map(({ id, type }) => [id, type]))
}
