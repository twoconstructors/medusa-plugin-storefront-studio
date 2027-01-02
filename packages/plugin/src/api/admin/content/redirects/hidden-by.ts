import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import {
  entryLink,
  isRecordKind,
  type RecordKind,
} from "../../../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import {
  parseAddress,
  type Redirect,
} from "../../../../modules/storefront-studio/domain/redirects"
import { describeLinks } from "../../../utils/described-links"
import { entriesAt, type EntryAddress } from "../../../utils/entries-at"
import { mayRead } from "../../../utils/may-read"

/** What visitors see at an old address, so that nobody is sent on from there. */
export type HiddenBy = {
  type: string
  id: string
  title: string
  /** Those of the redirect in which visitors see it, or `null` for all of them. */
  sales_channel_ids: string[] | null
}

type Asked = Pick<Redirect, "path" | "sales_channel_id">

/**
 * For each of these redirects, what is live at its address in one of its channels, in
 * any language. `null` when nothing is, or nothing that the role may see.
 */
export async function findHiddenBy(
  req: AuthenticatedMedusaRequest,
  redirects: Asked[]
): Promise<(HiddenBy | null)[]> {
  const service = req.scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const paths = await service.getPaths()
  // As the store route does, only the closest counts.
  const addresses = redirects.map(({ path }): EntryAddress | undefined => {
    const address = parseAddress(path)
    return address ? entriesAt(address.path, paths)[0] : undefined
  })
  const asked = addresses.flatMap((address) => address ?? [])
  const found = [
    ...(await service.listEntriesAt(
      asked.filter(({ type }) => !isRecordKind(type))
    )),
    ...(await findRecordsAt(req.scope, asked)),
  ]
  const described = new Map(
    (
      await describeLinks(
        req,
        found.map(({ type, id }) => entryLink(type, id))
      )
    ).map((target) => [target.link, target])
  )
  return redirects.map(({ sales_channel_id }, index) => {
    const address = addresses[index]
    for (const { type, slug, id } of found) {
      if (type !== address?.type || slug !== address.slug) {
        continue
      }
      const target = described.get(entryLink(type, id))
      if (target?.status !== "available") {
        continue
      }
      const { sales_channel_ids, name } = target
      const found = { type, id, title: name ?? "" }
      if (sales_channel_id === null) {
        return { ...found, sales_channel_ids }
      }
      const isShown =
        sales_channel_ids === null
          ? // A role that may not read channels is not told those of a product.
            type !== "product" || mayRead(req, "sales_channel")
          : sales_channel_ids.includes(sales_channel_id)
      if (isShown) {
        return { ...found, sales_channel_ids: null }
      }
    }
    return null
  })
}

/** The redirects as the admin's routes answer them. */
export async function withHiddenBy(
  req: AuthenticatedMedusaRequest,
  redirects: Redirect[]
): Promise<(Redirect & { hidden_by: HiddenBy | null })[]> {
  const hiddenBy = await findHiddenBy(req, redirects)
  return redirects.map((redirect, index) => ({
    ...redirect,
    hidden_by: hiddenBy[index] ?? null,
  }))
}

/** Medusa's records with these handles. */
async function findRecordsAt(
  scope: AuthenticatedMedusaRequest["scope"],
  addresses: EntryAddress[]
): Promise<(EntryAddress & { id: string })[]> {
  const products = scope.resolve(Modules.PRODUCT)
  const list: Record<
    RecordKind,
    (handle: string[]) => Promise<{ id: string; handle: string }[]>
  > = {
    product: (handle) =>
      products.listProducts(
        { handle },
        { select: ["id", "handle"], take: handle.length }
      ),
    collection: (handle) =>
      products.listProductCollections(
        { handle },
        { select: ["id", "handle"], take: handle.length }
      ),
    category: (handle) =>
      products.listProductCategories(
        { handle },
        { select: ["id", "handle"], take: handle.length }
      ),
  }
  const found: (EntryAddress & { id: string })[] = []
  for (const type of Object.keys(list) as RecordKind[]) {
    const handles = addresses.flatMap((address) =>
      address.type === type ? [address.slug] : []
    )
    if (handles.length > 0) {
      const records = await list[type]([...new Set(handles)])
      found.push(
        ...records.map(({ id, handle }) => ({ type, slug: handle, id }))
      )
    }
  }
  return found
}
