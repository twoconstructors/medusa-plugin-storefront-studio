import type { Context } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { contentTypes, recordIn, withoutReplaces } from "../../../definitions"
import {
  recordIdsOf,
  toDraft,
  toEntry,
  toVersion,
  toVersionSummary,
  type Draft,
  type EntryWith,
  type PreviewVersion,
  type Version,
  type VersionSummary,
} from "../entries"
import {
  findEntry,
  hasWrittenTexts,
  historyOf,
  lastVersion,
  notFound,
} from "./entries"
import type { Internals } from "./internals"
import { findHomepageId, placementsOf } from "./placements"
import { inOneSnapshot, read } from "./sql"

/* An entry with its draft, its history and the preview. */

export async function retrieveEntry(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<EntryWith<Draft>> {
  return await internals.inTransaction(
    (context) => retrieveEntry_(internals, id, context),
    inOneSnapshot(sharedContext)
  )
}

export async function retrieveEntry_(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<EntryWith<Draft>> {
  const entry = await findEntry(internals.service, id, sharedContext)
  if (!entry) {
    throw notFound(id)
  }
  const [version] = await internals.service.listStorefrontStudioEntryVersions(
    { entry_id: id, status: "draft" },
    {},
    sharedContext
  )
  if (!version) {
    throw notFound(id)
  }
  const history = await historyOf(id, sharedContext)
  const placements = await placementsOf(id, sharedContext)
  const draft = toDraft(version)
  return toEntry(
    entry,
    (await hasWrittenTexts(entry, version, sharedContext))
      ? withoutReplaces(draft)
      : draft,
    history,
    placements
  )
}

export async function listVersions(
  internals: Internals,
  entryId: string,
  page: { offset: number; limit: number },
  sharedContext: Context
): Promise<{ versions: VersionSummary[]; count: number }> {
  if (!(await findEntry(internals.service, entryId, sharedContext))) {
    throw notFound(entryId)
  }
  const [versions, count] =
    await internals.service.listAndCountStorefrontStudioEntryVersions(
      { entry_id: entryId, status: "published" },
      {
        select: [
          "number",
          "revision",
          "title",
          "slug",
          "created_at",
          "created_by",
          "starts_at",
        ],
        order: { number: "DESC" },
        skip: page.offset,
        take: page.limit,
      },
      sharedContext
    )
  return { versions: versions.map(toVersionSummary), count }
}

/** The largest number that the column can hold. */
const MAX_INTEGER = 2 ** 31 - 1

export async function retrieveVersion(
  internals: Internals,
  entryId: string,
  number: number,
  sharedContext: Context
): Promise<Version> {
  if (!(await findEntry(internals.service, entryId, sharedContext))) {
    throw notFound(entryId)
  }
  const [version] =
    Number.isInteger(number) && number > 0 && number <= MAX_INTEGER
      ? await internals.service.listStorefrontStudioEntryVersions(
          { entry_id: entryId, status: "published", number },
          {},
          sharedContext
        )
      : []
  if (!version) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `The entry "${entryId}" has no version with this number.`
    )
  }
  return toVersion(version)
}

export async function findPreview(
  internals: Internals,
  id: string,
  number: number | null,
  channelIds: string[],
  sharedContext: Context
): Promise<PreviewVersion | undefined> {
  return await internals.inTransaction(
    (context) => findPreview_(internals, id, number, channelIds, context),
    inOneSnapshot(sharedContext)
  )
}

async function findPreview_(
  internals: Internals,
  id: string,
  number: number | null,
  channelIds: string[],
  sharedContext: Context
): Promise<PreviewVersion | undefined> {
  const entry = await findEntry(internals.service, id, sharedContext)
  if (!entry) {
    return undefined
  }
  const recordIds = recordIdsOf(entry)
  const { record, role } = contentTypes.get(entry.type) ?? {}
  if (record !== undefined && recordIn(recordIds) === null) {
    // Its channels are those of a record that the caller could not ask for, and
    // its own `null` would mean all.
    return undefined
  }
  if (role !== undefined) {
    // It has no preview, and its placement says its channel, not its `null`.
    return undefined
  }
  const [version] = await internals.service.listStorefrontStudioEntryVersions(
    {
      entry_id: id,
      ...(number === null
        ? { status: "draft" }
        : { status: "published", number }),
    },
    {},
    sharedContext
  )
  if (!version) {
    return undefined
  }
  const content = toDraft(version)
  const { sales_channel_ids } = content
  if (
    sales_channel_ids !== null &&
    !sales_channel_ids.some((channelId) => channelIds.includes(channelId))
  ) {
    return undefined
  }
  const publishedAt = number === null ? entry.published_at : version.created_at
  return {
    id,
    type: entry.type,
    ...recordIds,
    published_at: publishedAt && new Date(publishedAt).toISOString(),
    is_homepage: (await findHomepageId(channelIds, sharedContext)) === id,
    content,
  }
}

export async function lastPublishedFields(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<Record<string, unknown> | undefined> {
  const last = await lastVersion(id, sharedContext)
  const [version] = last
    ? await read<{ fields: Record<string, unknown> }>(
        `select content->'fields' as fields
         from storefront_studio_entry_version where id = ?`,
        [last.id],
        sharedContext
      )
    : []
  return version?.fields
}
