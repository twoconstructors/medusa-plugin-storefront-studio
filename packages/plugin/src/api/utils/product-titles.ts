import { isGranted } from "@medusajs/framework"
import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  ContainerRegistrationKeys,
  Modules,
  PolicyOperation,
} from "@medusajs/framework/utils"
import type {
  ImageEntry,
  ImageUse,
} from "../../modules/storefront-studio/images"
import { messageOf } from "../../workflows/steps/medusa-texts"

type ScopedRequest = Pick<AuthenticatedMedusaRequest, "scope" | "rbac_context">

/**
 * Puts the product's title now where an entry describes a product, and sorts the
 * entries by title again. The title stays `""` when the product is gone, for a role
 * that may not read products, and when the products cannot be read: an answer about
 * an image that is saved, or cannot be deleted, must not fail for that.
 */
async function titlesFor(
  req: ScopedRequest,
  entries: ImageEntry[]
): Promise<<Entry extends ImageEntry>(entries: Entry[]) => Entry[]> {
  const ids = [
    ...new Set(entries.flatMap(({ product_id }) => product_id ?? [])),
  ]
  if (ids.length === 0 || !mayReadProducts(req)) {
    return (entries) => entries
  }
  let titles: Map<string, string>
  try {
    const products = await req.scope
      .resolve(Modules.PRODUCT)
      .listProducts({ id: ids }, { select: ["id", "title"], take: ids.length })
    titles = new Map(products.map(({ id, title }) => [id, title]))
  } catch (error) {
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `The titles of the products whose descriptions use an image could not be read: ${messageOf(error)}`
      )
    return (entries) => entries
  }
  return (entries) =>
    entries
      .map((entry) =>
        entry.product_id === null
          ? entry
          : { ...entry, title: titles.get(entry.product_id) ?? "" }
      )
      .sort((a, b) =>
        a.title.toLowerCase().localeCompare(b.title.toLowerCase())
      )
}

/** The same for the entries that an error names. */
export async function withProductTitles(
  req: ScopedRequest,
  entries: ImageEntry[]
): Promise<ImageEntry[]> {
  return (await titlesFor(req, entries))(entries)
}

/** An image that is read alone, as the admin routes return it. */
export async function withEntryTitles<ImageForm extends ImageUse>(
  req: ScopedRequest,
  image: ImageForm
): Promise<ImageForm> {
  const { used_in, earlier_versions } = image
  const named = await titlesFor(req, [...used_in, ...earlier_versions])
  return {
    ...image,
    used_in: named(used_in),
    earlier_versions: named(earlier_versions),
  }
}

/**
 * Whether the role may see a product's title, as Medusa's own routes ask. The
 * route has checked another permission before, and Medusa keeps all of the role's
 * on the request then. Always in a store without roles.
 */
function mayReadProducts({ rbac_context }: ScopedRequest): boolean {
  return (
    !MedusaModule.isInstalled(Modules.RBAC) ||
    isGranted(
      new Set(rbac_context?.permissions),
      "product",
      PolicyOperation.read
    )
  )
}
