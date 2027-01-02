import type { Context } from "@medusajs/framework/types"
import {
  imageReferences,
  type RecordIds,
  type StoredContent,
  type StoreImage,
} from "../../../definitions"
import { isStorableText } from "../../../definitions/storable-text"
import { recordIdsOf, type EntryRow } from "../entries"
import { ImageInUseError } from "../errors"
import {
  imageNotFound,
  toImage,
  toImageDetails,
  type Image,
  type ImageColumns,
  type ImageDetails,
  type ImageEntry,
  type ImageFilters,
  type ImageOrder,
  type ImageRow,
  type ImageUse,
  type LiveImageEntry,
  type NewImage,
} from "../images"
import {
  localeAddresses,
  localeModel,
  toAddresses,
  type LiveRow,
} from "../live"
import type { Internals } from "./internals"
import {
  addDates,
  containing,
  inOneSnapshot,
  isLiveVersion,
  read,
  textArray,
} from "./sql"

/* The library of images, and where an image is used. */

/**
 * Replaces the images that a version names with these, in the transaction that
 * writes the version. `lockImages` must have returned them.
 */
export async function writeImageUse_(
  internals: Internals,
  entryId: string,
  versionId: string,
  imageIds: string[],
  sharedContext: Context
): Promise<void> {
  const current = await internals.imageUsage.list(
    { version_id: versionId },
    {},
    sharedContext
  )
  const named = new Set(imageIds)
  await internals.imageUsage.delete(
    current.flatMap(({ id, image_id }) => (named.has(image_id) ? [] : [id])),
    sharedContext
  )
  const known = new Set(current.map(({ image_id }) => image_id))
  await internals.imageUsage.upsert(
    imageIds
      .filter((id) => !known.has(id))
      .map((image_id) => ({
        image_id,
        entry_id: entryId,
        version_id: versionId,
      })),
    sharedContext
  )
}

export async function addImage(
  internals: Internals,
  input: NewImage,
  sharedContext: Context
): Promise<ImageDetails> {
  return toImageDetails(
    await internals.inTransaction(
      (context) => addImage_(internals, input, context),
      sharedContext
    ),
    {
      used_in: [],
      earlier_versions: [],
    }
  )
}

async function addImage_(
  internals: Internals,
  input: NewImage,
  sharedContext: Context
): Promise<ImageRow> {
  return await internals.images.create({ ...input, alt: "" }, sharedContext)
}

export async function listImages(
  internals: Internals,
  filters: ImageFilters,
  page: { order: ImageOrder; offset: number; limit: number },
  sharedContext: Context
): Promise<{ images: Image[]; count: number }> {
  return await internals.inTransaction(
    (context) => listImages_(internals, filters, page, context),
    inOneSnapshot(sharedContext)
  )
}

async function listImages_(
  internals: Internals,
  filters: ImageFilters,
  page: { order: ImageOrder; offset: number; limit: number },
  sharedContext: Context
): Promise<{ images: Image[]; count: number }> {
  const { conditions, values } = imageConditions(filters)
  const from = `from storefront_studio_image i
    where i.deleted_at is null
      ${conditions.map((condition) => `and ${condition}`).join(" ")}`
  const [{ count }] = await read<{ count: string }>(
    `select count(*) as count ${from}`,
    values,
    sharedContext
  )
  const rows = await read<ImageRow>(
    `select i.* ${from}
     order by ${imagesSortedBy[page.order]}, i.id desc limit ? offset ?`,
    [...values, page.limit, page.offset],
    sharedContext
  )
  const usageCounts = await countImageUse(
    rows.map(({ id }) => id),
    sharedContext
  )
  return {
    images: rows.map((row) => toImage(row, usageCounts.get(row.id) ?? 0)),
    count: Number(count),
  }
}

export async function retrieveImage(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<ImageDetails> {
  return await internals.inTransaction(
    (context) => retrieveImage_(internals, id, context),
    inOneSnapshot(sharedContext)
  )
}

async function retrieveImage_(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<ImageDetails> {
  const row = await findImage(id, "", sharedContext)
  if (!row) {
    throw imageNotFound(id)
  }
  return toImageDetails(row, await findImageUse(id, sharedContext))
}

export async function findImageIds(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<string[]> {
  return await existingImages(ids, "", sharedContext)
}

export async function findStoreImages(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<(StoreImage & { id: string })[]> {
  return await read<StoreImage & { id: string }>(
    `select id, url, alt, width, height from storefront_studio_image
     where id in (select jsonb_array_elements_text(?::jsonb))
       and deleted_at is null`,
    [JSON.stringify(ids)],
    sharedContext
  )
}

export async function findLiveImageEntries(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<LiveImageEntry[]> {
  const entries = await read<
    Pick<EntryRow, "id" | "type" | "record_id" | "slug"> & {
      locale_rows: LiveRow[]
    }
  >(
    `select e.id, e.type, e.record_id, e.slug, coalesce((
       select json_agg(json_build_object('locale', l.locale, 'slug', l.slug))
       from storefront_studio_entry_locale l
       where l.entry_id = e.id and l.deleted_at is null
     ), '[]') as locale_rows
     from ${imageUse}
     where u.image_id = ? and u.deleted_at is null and ${isLiveVersion}
     order by e.id`,
    [id],
    sharedContext
  )
  return entries.map(({ locale_rows, record_id, ...entry }) => ({
    ...entry,
    ...recordIdsOf({ ...entry, record_id }),
    locales: localeAddresses(
      toAddresses({ slug: entry.slug, rows: { [localeModel]: locale_rows } })
    ),
  }))
}

export async function changeImage(
  internals: Internals,
  id: string,
  change: (image: Required<ImageColumns>) => Promise<ImageColumns>,
  sharedContext: Context
): Promise<ImageDetails | undefined> {
  const changed = await internals.inTransaction(
    (context) => changeImage_(internals, id, change, context),
    sharedContext
  )
  return changed && toImageDetails(changed.row, changed.use)
}

async function changeImage_(
  internals: Internals,
  id: string,
  change: (image: Required<ImageColumns>) => Promise<ImageColumns>,
  sharedContext: Context
): Promise<{ row: ImageRow; use: ImageUse } | undefined> {
  // Not `for update`, so that content that uses the image can still be saved.
  const row = await findImage(id, "for no key update", sharedContext)
  if (!row) {
    return undefined
  }
  // Not after the commit: a failure there could not be undone.
  const use = await findImageUse(id, sharedContext)
  const columns = await change({ name: row.name, alt: row.alt })
  return {
    row:
      Object.keys(columns).length > 0
        ? await internals.images.update({ id, ...columns }, sharedContext)
        : row,
    use,
  }
}

export async function deleteImage(
  internals: Internals,
  id: string,
  removeTexts: (fileId: string) => Promise<void>,
  sharedContext: Context
): Promise<string | undefined> {
  return await internals.inTransaction(
    (context) => deleteImage_(internals, id, removeTexts, context),
    sharedContext
  )
}

async function deleteImage_(
  internals: Internals,
  id: string,
  removeTexts: (fileId: string) => Promise<void>,
  sharedContext: Context
): Promise<string | undefined> {
  const row = await findImage(id, "for update", sharedContext)
  if (!row) {
    return undefined
  }
  // After the lock, so this has what the last save left.
  const { used_in } = await findImageUse(id, sharedContext)
  if (used_in.length > 0) {
    throw new ImageInUseError(used_in)
  }
  await removeTexts(row.file_id)
  // Those of earlier versions.
  await internals.imageUsage.delete({ image_id: id }, sharedContext)
  await internals.images.delete(id, sharedContext)
  return row.file_id
}

const imagesSortedBy: Record<ImageOrder, string> = {
  name: "lower(i.name)",
  "-name": "lower(i.name) desc",
  created_at: "i.created_at",
  "-created_at": "i.created_at desc",
}

/** In SQL, each use `u` of an image by a version `v` of the entry `e`. */
const imageUse = `storefront_studio_image_usage u
  join storefront_studio_entry_version v
    on v.id = u.version_id and v.deleted_at is null
  join storefront_studio_entry e on e.id = u.entry_id and e.deleted_at is null`

/**
 * The same that it keeps its images from being deleted: the draft does too, and what
 * is to go live.
 */
const needsItsImages = `(v.status in ('draft', 'scheduled') or ${isLiveVersion})`

/** The filters in SQL, for the image `i`. */
function imageConditions({ q, type, created_at, is_used }: ImageFilters): {
  conditions: string[]
  values: string[]
} {
  const conditions: string[] = []
  const values: string[] = []
  const add = (condition: string, ...itsValues: string[]) => {
    conditions.push(condition)
    values.push(...itsValues)
  }
  if (q) {
    // As names are stored.
    add("i.name ilike ?", containing(q.normalize("NFC")))
  }
  if (type) {
    add(`i.type = any(${textArray(type)})`, ...type)
  }
  if (is_used !== undefined) {
    add(
      `${is_used ? "" : "not "}exists (
        select 1 from ${imageUse}
        where u.image_id = i.id and u.deleted_at is null and ${needsItsImages}
      )`
    )
  }
  addDates("i.created_at", created_at, add)
  return { conditions, values }
}

/** The images that content names, also those that do not exist. */
export function imageIdsIn(type: string, content: StoredContent): string[] {
  return [...new Set(imageReferences(type, content).map(({ id }) => id))]
}

/** The same for an entry's content. None when there is no such entry. */
export async function imageIdsOf(
  entryId: string,
  content: StoredContent,
  sharedContext: Context
): Promise<string[]> {
  if (!isStorableText(entryId)) {
    return []
  }
  const [entry] = await read<{ type: string }>(
    `select type from storefront_studio_entry
     where id = ? and deleted_at is null`,
    [entryId],
    sharedContext
  )
  return entry ? imageIdsIn(entry.type, content) : []
}

/** The ones of these images that exist. `lock` is SQL. */
async function existingImages(
  ids: string[],
  lock: "" | "for key share",
  sharedContext: Context
): Promise<string[]> {
  if (ids.length === 0) {
    return []
  }
  const rows = await read<{ id: string }>(
    `select id from storefront_studio_image
     where id in (select jsonb_array_elements_text(?::jsonb))
       and deleted_at is null
     order by id ${lock}`,
    // One value, because a draft can name more than a query takes values.
    [JSON.stringify(ids)],
    sharedContext
  )
  return rows.map(({ id }) => id)
}

/**
 * Before a version that names these images is written: returns the ones that
 * exist, which nobody can delete until the transaction ends. Others can still use
 * them, and change their name and alt text. They are locked in sorted order and
 * before anything else, because whoever deletes one can take a while, and the
 * entry and its draft stay free then.
 */
export async function lockImages(
  ids: string[],
  sharedContext: Context
): Promise<string[]> {
  return await existingImages(ids, "for key share", sharedContext)
}

/** Locks the images of an entry's draft and of all its versions in the same way. */
export async function lockImagesOf(
  entryId: string,
  sharedContext: Context
): Promise<void> {
  await read(
    `select id from storefront_studio_image
     where id in (
         select image_id from storefront_studio_image_usage
         where entry_id = ? and deleted_at is null
       ) and deleted_at is null
     order by id for key share`,
    [entryId],
    sharedContext
  )
}

/** The entries that name an image, by title. */
async function findImageUse(
  id: string,
  sharedContext: Context
): Promise<ImageUse> {
  const rows = await read<
    Omit<ImageEntry, keyof RecordIds> &
      Pick<EntryRow, "record_id"> & { is_used: boolean; count: number }
  >(
    `select e.id, e.type, e.record_id, draft.title, coalesce((
         select json_agg(
           json_build_object(
             'id', p.id, 'role', p.role, 'sales_channel_id', p.sales_channel_id
           ) order by p.role, p.sales_channel_id nulls first
         )
         from storefront_studio_placement p
         where p.entry_id = e.id and p.deleted_at is null
       ), '[]') as placements,
       bool_or(${needsItsImages}) as is_used, count(*)::int as count
     from ${imageUse}
     join storefront_studio_entry_version draft
       on draft.entry_id = e.id and draft.status = 'draft'
         and draft.deleted_at is null
     where u.image_id = ? and u.deleted_at is null
     group by e.id, e.type, e.record_id, draft.title
     order by lower(draft.title), e.id`,
    [id],
    sharedContext
  )
  const entries = rows.map(({ record_id, ...entry }) => ({
    ...entry,
    ...recordIdsOf({ ...entry, record_id }),
  }))
  return {
    used_in: entries.flatMap(({ is_used, count: _count, ...entry }) =>
      is_used ? [entry] : []
    ),
    earlier_versions: entries.flatMap(({ is_used, ...entry }) =>
      is_used ? [] : [entry]
    ),
  }
}

/** The number of entries that use each image, for those that have some. */
async function countImageUse(
  ids: string[],
  sharedContext: Context
): Promise<Map<string, number>> {
  const rows = await read<{ image_id: string; count: number }>(
    `select u.image_id, count(distinct u.entry_id)::int as count
     from ${imageUse}
     where u.image_id = any(${textArray(ids)}) and u.deleted_at is null
       and ${needsItsImages}
     group by u.image_id`,
    ids,
    sharedContext
  )
  return new Map(rows.map(({ image_id, count }) => [image_id, count]))
}

/** `lock` is SQL, for a transaction that changes or deletes the image. */
async function findImage(
  id: string,
  lock: "" | "for no key update" | "for update",
  sharedContext: Context
): Promise<ImageRow | undefined> {
  // PostgreSQL would fail on it, and no image can have it.
  if (!isStorableText(id)) {
    return undefined
  }
  const [row] = await read<ImageRow>(
    `select * from storefront_studio_image
     where id = ? and deleted_at is null ${lock}`,
    [id],
    sharedContext
  )
  return row
}

/** Without those that do not exist any more. */
export async function urlsOfImages(
  ids: string[],
  sharedContext: Context
): Promise<Map<string, string>> {
  if (ids.length === 0) {
    return new Map()
  }
  const images = await read<{ id: string; url: string }>(
    `select id, url from storefront_studio_image
     where id = any(${textArray(ids)}) and deleted_at is null`,
    ids,
    sharedContext
  )
  return new Map(images.map(({ id, url }) => [id, url]))
}
