import type { Context } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { contentTypes, joinsOf, listsOf } from "../../../definitions"
import { POST } from "../../../definitions/content-types/post"
import { POST_CATEGORY } from "../../../definitions/content-types/post-category"
import { isStorableText } from "../../../definitions/storable-text"
import { SALES_CHANNEL_REQUIRED } from "../domain/errors"
import {
  productModel,
  localeModel,
  toLiveEntry,
  type LiveEntry,
  type ReachableEntry,
} from "../domain/live"
import { slotOf } from "../domain/placements"
import { findEntry, findRecordEntry } from "./entries"
import type { Internals } from "./internals"
import { readRows_, readShown_ } from "./live-rows"
import { findHomepageId } from "./placements"
import {
  isInChannels,
  read,
  readPage_,
  singleChannel,
  textArray,
  type Page,
} from "./sql"

/* What the Store API reads of live entries. */

/** Of the entries of one type that are live in one of the channels. */
export type LiveEntryFilters = {
  type: string
  sales_channel_ids: string[]
  /** A language of the store, or `null` for the original. */
  locale: string | null
  /** The address of a category that is live, for posts in it. */
  category?: string
}

export async function findLiveEntry_(
  internals: Internals,
  type: string,
  slug: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  // PostgreSQL would fail on them, and no entry can have them.
  if (!isStorableText(type) || !isStorableText(slug)) {
    return undefined
  }
  const id = await findLiveAddress(
    type,
    slug,
    channelIds,
    locale,
    sharedContext
  )
  const homepageId = await findHomepageId(channelIds, sharedContext)
  return await readLiveEntry_(internals, id, homepageId, locale, sharedContext)
}

export async function isLiveAt(
  internals: Internals,
  type: string,
  slug: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<boolean> {
  const id = await findLiveAddress(
    type,
    slug,
    channelIds,
    locale,
    sharedContext
  )
  return id !== undefined
}

export async function findMovedEntryId_(
  internals: Internals,
  type: string,
  slug: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<string | undefined> {
  // PostgreSQL would fail on them, and no entry can have them.
  if (!isStorableText(type) || !isStorableText(slug)) {
    return undefined
  }
  if (
    (await findLiveAddress(type, slug, channelIds, locale, sharedContext)) !==
    undefined
  ) {
    return undefined
  }
  // No language has an empty code, so the original finds no row of one.
  const [found] = await read<{ id: string }>(
    `select e.id from storefront_studio_old_address a
     join storefront_studio_entry e
       on e.id = a.entry_id and e.deleted_at is null
     where a.slug = ? and (a.locale is null or a.locale = ?)
       and a.deleted_at is null
       and e.type = ? and e.published_at is not null
       and ${isInChannels}
       and not exists (
         select 1 from storefront_studio_entry_locale l
         where l.entry_id = e.id and l.locale = ? and not l.is_enabled
           and l.deleted_at is null
       )
     order by a.stopped_at desc, e.id limit 1`,
    [slug, locale ?? "", type, textArray(channelIds), locale ?? ""],
    sharedContext
  )
  return found?.id
}

export async function findLiveEntryById_(
  internals: Internals,
  id: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  // PostgreSQL would fail on it, and no entry can have it.
  if (!isStorableText(id)) {
    return undefined
  }
  const [found] = await read<{ id: string }>(
    `select e.id from storefront_studio_entry e
     where e.id = ? and e.deleted_at is null and ${isInChannels}`,
    [id, textArray(channelIds)],
    sharedContext
  )
  const entry = await readLiveEntry_(
    internals,
    found?.id,
    await findHomepageId(channelIds, sharedContext),
    locale,
    sharedContext
  )
  return entry && (entry.locale === locale || entry.is_homepage)
    ? entry
    : undefined
}

export async function findLiveRecordEntry_(
  internals: Internals,
  type: string,
  recordId: string,
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  // PostgreSQL would fail on it, and no entry can have it.
  if (!isStorableText(recordId)) {
    return undefined
  }
  // Only a page is ever a homepage.
  const entry = await readLiveEntry_(
    internals,
    await findRecordEntry(type, recordId, sharedContext),
    undefined,
    locale,
    sharedContext
  )
  // One that is off in the language comes back in the original.
  return entry?.locale === locale ? entry : undefined
}

export async function findHomepage_(
  internals: Internals,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  const homepageId = await findHomepageId(channelIds, sharedContext)
  if (homepageId === undefined) {
    return undefined
  }
  // A placement should not lead outside its channel. If one ever does, the
  // page stays hidden, as it is at its own address.
  const [found] = await read<{ id: string }>(
    `select e.id from storefront_studio_entry e
     where e.id = ? and e.deleted_at is null and ${isInChannels}`,
    [homepageId, textArray(channelIds)],
    sharedContext
  )
  return await readLiveEntry_(
    internals,
    found?.id,
    homepageId,
    locale,
    sharedContext
  )
}

export async function findLiveRoleEntry_(
  internals: Internals,
  type: string,
  channelIds: string[],
  locale: string | null,
  place: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  // PostgreSQL would fail on it, and no placement can have it.
  const role = isStorableText(place ?? "")
    ? slotOf(type, null, place)?.role
    : undefined
  if (role === undefined) {
    return undefined
  }
  const single = singleChannel(channelIds)
  const [found] = await read<{ id: string }>(
    `select e.id from storefront_studio_placement p
     join storefront_studio_entry e
       on e.id = p.entry_id and e.deleted_at is null
     where p.role = ? and p.deleted_at is null and e.published_at is not null
       and (p.sales_channel_id is null
         or p.sales_channel_id = any(?::text[]))
     order by p.sales_channel_id nulls last limit 1`,
    [role, textArray(single)],
    sharedContext
  )
  // Only a page is ever a homepage.
  return await readLiveEntry_(
    internals,
    found?.id,
    undefined,
    locale,
    sharedContext
  )
}

/** `undefined` when there is no such entry, or when it is not live. */
async function readLiveEntry_(
  internals: Internals,
  id: string | undefined,
  homepageId: string | undefined,
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  const entry =
    id === undefined ? undefined : await findEntry(internals, id, sharedContext)
  // Before its rows are read, of which there are none.
  if (!entry || entry.published_at === null) {
    return undefined
  }
  const { rows } = await readShown_(internals, entry, sharedContext)
  return toLiveEntry(entry, rows, homepageId, locale)
}

export async function listAndCountLiveEntries_(
  internals: Internals,
  { type, sales_channel_ids, locale, category: slug }: LiveEntryFilters,
  { skip, take }: Omit<Page, "order">,
  sharedContext: Context
): Promise<[entries: LiveEntry[], count: number]> {
  const definition = contentTypes.get(type)
  if (!definition) {
    return [[], 0]
  }
  const isPosts = type === POST
  const category =
    slug === undefined || !isPosts
      ? undefined
      : await findLiveEntry_(
          internals,
          POST_CATEGORY,
          slug,
          sales_channel_ids,
          locale,
          sharedContext
        )
  if (slug !== undefined && !category) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "There is no published content at this address."
    )
  }
  const conditions = [
    "e.type = ?",
    "e.published_at is not null",
    "e.deleted_at is null",
    isInChannels,
  ]
  const values = [type, textArray(sales_channel_ids)]
  if (locale !== null) {
    conditions.push(
      `not exists (
         select 1 from storefront_studio_entry_locale l
         where l.entry_id = e.id and l.locale = ? and not l.is_enabled
           and l.deleted_at is null
       )`
    )
    values.push(locale)
  }
  if (category) {
    conditions.push(
      `exists (
         select 1 from storefront_studio_post_in_category c
         where c.entry_id = e.id and c.category_id = ?
           and c.deleted_at is null
       )`
    )
    values.push(category.id)
  }
  const posts = `join storefront_studio_post p
    on p.entry_id = e.id and p.deleted_at is null`
  const [found, count] = await readPage_<{ id: string }>(
    internals,
    "e.id",
    {
      from: `from storefront_studio_entry e ${isPosts ? posts : ""}
        where ${conditions.join(" and ")}`,
      values,
    },
    {
      order: `${isPosts ? "p.date" : "e.published_at"} desc, e.id desc`,
      skip,
      take,
    },
    sharedContext
  )

  const ids = found.map(({ id }) => id)
  const entries = await internals.list(
    internals.entries,
    { id: ids },
    {},
    sharedContext
  )
  // All of an entry but its blocks.
  const shown = [
    definition.model,
    ...listsOf(definition).map(([, list]) => list.model),
    ...joinsOf(definition).map(([, join]) => join.model),
    productModel,
    localeModel,
  ]
  const rows = await readRows_(internals, shown, ids, sharedContext, definition)
  const homepageId = await findHomepageId(sales_channel_ids, sharedContext)
  const entryById = new Map(entries.map((entry) => [entry.id, entry]))
  return [
    ids.flatMap((id) => {
      const entry = entryById.get(id)
      return (
        (entry && toLiveEntry(entry, rows.get(id) ?? {}, homepageId, locale)) ??
        []
      )
    }),
    count,
  ]
}

export async function listReachableEntries_(
  internals: Internals,
  ids: string[],
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<ReachableEntry[]> {
  const entries = await read<ReachableEntry & { is_enabled: boolean }>(
    `select e.id, e.type, e.title, coalesce(l.slug, e.slug) as slug,
            coalesce(l.is_enabled, true) as is_enabled
     from storefront_studio_entry e
     left join storefront_studio_entry_locale l
       on l.entry_id = e.id and l.locale = ? and l.deleted_at is null
     where e.id = any(?::text[])
       and e.published_at is not null
       and e.deleted_at is null and ${isInChannels}`,
    // No language has an empty code, so the original finds no row of one.
    [locale ?? "", textArray(ids), textArray(channelIds)],
    sharedContext
  )
  if (entries.length === 0) {
    return []
  }
  const homepageId = await findHomepageId(channelIds, sharedContext)
  return entries.flatMap(({ is_enabled, ...entry }) => {
    const is_homepage = entry.id === homepageId
    return is_enabled || is_homepage
      ? [{ ...entry, is_homepage, locale: is_enabled ? locale : null }]
      : []
  })
}

/** The id of the entry that `findLiveEntry` finds. */
async function findLiveAddress(
  type: string,
  slug: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<string | undefined> {
  const found =
    locale === null
      ? await read<{ id: string }>(
          `select e.id from storefront_studio_entry e
           where e.type = ? and e.slug = ? and e.deleted_at is null
             and ${isInChannels}
           limit 2`,
          [type, slug, textArray(channelIds)],
          sharedContext
        )
      : await read<{ id: string }>(
          `select e.id from storefront_studio_entry e
           where e.id in (
               -- Its own address in the language.
               select l.entry_id from storefront_studio_entry_locale l
               where l.slug = ? and l.locale = ? and l.is_enabled
                 and l.deleted_at is null
               union all
               -- The original's, unless it has its own there or is off.
               select o.id from storefront_studio_entry o
               where o.type = ? and o.slug = ? and o.deleted_at is null
                 and not exists (
                   select 1 from storefront_studio_entry_locale l
                   where l.entry_id = o.id and l.locale = ?
                     and (l.slug is not null or not l.is_enabled)
                     and l.deleted_at is null
                 )
             )
             and e.type = ? and e.deleted_at is null
             and ${isInChannels}
           limit 2`,
          [slug, locale, type, slug, locale, type, textArray(channelIds)],
          sharedContext
        )
  if (found.length > 1) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Several sales channels of the publishable key have content at this address. Name one of them in `sales_channel_id`.",
      SALES_CHANNEL_REQUIRED
    )
  }
  return found[0]?.id
}
