import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  recordIn,
  recordKinds,
  type DescribedRecord,
  type RecordKind,
} from "../../definitions"
import type {
  ImageEntry,
  ImageUse,
} from "../../modules/storefront-studio/domain/images"
import { messageOf } from "../../workflows/steps/medusa-texts"
import { mayRead, RECORD_RESOURCES } from "./may-read"

type Scope = AuthenticatedMedusaRequest["scope"]
type ScopedRequest = Pick<AuthenticatedMedusaRequest, "scope" | "rbac_context">

/** What Medusa calls these records, by their ids. One that is gone is missing. */
export async function namesOf(
  scope: Scope,
  kind: RecordKind,
  ids: string[]
): Promise<Map<string, string>> {
  if (ids.length === 0) {
    return new Map()
  }
  const service = scope.resolve(Modules.PRODUCT)
  const filters = { id: ids }
  const titled = { select: ["id" as const, "title" as const], take: ids.length }
  const named = { select: ["id" as const, "name" as const], take: ids.length }
  const found =
    kind === "category"
      ? (await service.listProductCategories(filters, named)).map(
          ({ id, name }) => ({ id, title: name })
        )
      : kind === "collection"
        ? await service.listProductCollections(filters, titled)
        : await service.listProducts(filters, titled)
  return new Map(found.map(({ id, title }) => [id, title]))
}

const keyOf = ({ kind, id }: DescribedRecord) => `${kind}:${id}`

/**
 * Puts the name that a product, a collection or a category has now where an entry
 * describes one, and sorts the entries by title again. The title stays `""` when the
 * record is gone, for a role that may not read such records, and when they cannot be
 * read: an answer about an image that is saved, or cannot be deleted, must not fail
 * for that.
 */
async function titlesFor(
  req: ScopedRequest,
  entries: ImageEntry[]
): Promise<<Entry extends ImageEntry>(entries: Entry[]) => Entry[]> {
  const records = entries.flatMap((entry) => recordIn(entry) ?? [])
  const titles = new Map<string, string>()
  let isRead = false
  for (const kind of recordKinds) {
    const ids = [
      ...new Set(
        records.flatMap((record) => (record.kind === kind ? record.id : []))
      ),
    ]
    if (ids.length === 0 || !mayRead(req, RECORD_RESOURCES[kind])) {
      continue
    }
    try {
      for (const [id, title] of await namesOf(req.scope, kind, ids)) {
        titles.set(keyOf({ kind, id }), title)
      }
      isRead = true
    } catch (error) {
      req.scope
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(
          `The names of what uses an image (${kind}) could not be read: ${messageOf(error)}`
        )
    }
  }
  if (!isRead) {
    return (entries) => entries
  }
  return (entries) =>
    entries
      .map((entry) => {
        const record = recordIn(entry)
        return record === null
          ? entry
          : { ...entry, title: titles.get(keyOf(record)) ?? "" }
      })
      .sort((a, b) =>
        a.title.toLowerCase().localeCompare(b.title.toLowerCase())
      )
}

/** The same for the entries that an error names. */
export async function withRecordTitles(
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
