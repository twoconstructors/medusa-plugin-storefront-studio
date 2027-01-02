import type { Context } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { contentTypes, joinsOf, listsOf } from "../../../definitions"
import { POST } from "../../../definitions/content-types/post"
import { POST_CATEGORY } from "../../../definitions/content-types/post-category"
import { isStorableText } from "../../../definitions/storable-text"
import { SALES_CHANNEL_REQUIRED } from "../errors"
import {
  productFilter,
  productModel,
  localeModel,
  toLiveEntry,
  type LiveEntry,
  type LiveRow,
  type LiveRows,
  type ReachableEntry,
} from "../live"
import { slotOf } from "../placements"
import { findEntry, findRecordEntry } from "./entries"
import type { Internals } from "./internals"
import { readLive_ } from "./live-rows"
import { findHomepageId } from "./placements"
import {
  inOneSnapshot,
  isInChannels,
  read,
  singleChannel,
  textArray,
} from "./sql"

/* What the Store API reads of live entries. */

export async function findLiveEntry(
  internals: Internals,
  type: string,
  slug: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  return await internals.inTransaction(
    (context) =>
      findLiveEntry_(internals, type, slug, channelIds, locale, context),
    inOneSnapshot(sharedContext)
  )
}

async function findLiveEntry_(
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

export async function findMovedEntryId(
  internals: Internals,
  type: string,
  slug: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<string | undefined> {
  return await internals.inTransaction(
    (context) =>
      findMovedEntryId_(internals, type, slug, channelIds, locale, context),
    inOneSnapshot(sharedContext)
  )
}

async function findMovedEntryId_(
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
       and ${isInChannels(channelIds)}
       and not exists (
         select 1 from storefront_studio_entry_locale l
         where l.entry_id = e.id and l.locale = ? and not l.is_enabled
           and l.deleted_at is null
       )
     order by a.stopped_at desc, e.id limit 1`,
    [slug, locale ?? "", type, ...channelIds, locale ?? ""],
    sharedContext
  )
  return found?.id
}

export async function findLiveEntryById(
  internals: Internals,
  id: string,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  return await internals.inTransaction(
    (context) => findLiveEntryById_(internals, id, channelIds, locale, context),
    inOneSnapshot(sharedContext)
  )
}

async function findLiveEntryById_(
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
     where e.id = ? and e.deleted_at is null and ${isInChannels(channelIds)}`,
    [id, ...channelIds],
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

export async function findLiveRecordEntry(
  internals: Internals,
  type: string,
  recordId: string,
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  return await internals.inTransaction(
    (context) =>
      findLiveRecordEntry_(internals, type, recordId, locale, context),
    inOneSnapshot(sharedContext)
  )
}

async function findLiveRecordEntry_(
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

export async function findHomepage(
  internals: Internals,
  channelIds: string[],
  locale: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  return await internals.inTransaction(
    (context) => findHomepage_(internals, channelIds, locale, context),
    inOneSnapshot(sharedContext)
  )
}

async function findHomepage_(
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
     where e.id = ? and e.deleted_at is null and ${isInChannels(channelIds)}`,
    [homepageId, ...channelIds],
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

export async function findLiveRoleEntry(
  internals: Internals,
  type: string,
  channelIds: string[],
  locale: string | null,
  place: string | null,
  sharedContext: Context
): Promise<LiveEntry | undefined> {
  return await internals.inTransaction(
    (context) =>
      findLiveRoleEntry_(internals, type, channelIds, locale, place, context),
    inOneSnapshot(sharedContext)
  )
}

async function findLiveRoleEntry_(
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
         or p.sales_channel_id = any(${textArray(single)}))
     order by p.sales_channel_id nulls last limit 1`,
    [role, ...single],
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
    id === undefined
      ? undefined
      : await findEntry(internals.service, id, sharedContext)
  if (!entry) {
    return undefined
  }
  const { rows } = await readLive_(internals, entry, sharedContext)
  return toLiveEntry(entry, rows, homepageId, locale)
}

export async function listLiveEntries(
  internals: Internals,
  type: string,
  channelIds: string[],
  locale: string | null,
  page: { offset: number; limit: number; category?: string },
  sharedContext: Context
): Promise<{ entries: LiveEntry[]; count: number } | undefined> {
  return await internals.inTransaction(
    (context) =>
      listLiveEntries_(internals, type, channelIds, locale, page, context),
    inOneSnapshot(sharedContext)
  )
}

async function listLiveEntries_(
  internals: Internals,
  type: string,
  channelIds: string[],
  locale: string | null,
  page: { offset: number; limit: number; category?: string },
  sharedContext: Context
): Promise<{ entries: LiveEntry[]; count: number } | undefined> {
  const definition = contentTypes.get(type)
  if (!definition) {
    return { entries: [], count: 0 }
  }
  const isPosts = type === POST
  const category =
    page.category === undefined
      ? undefined
      : await findLiveEntry_(
          internals,
          POST_CATEGORY,
          page.category,
          channelIds,
          locale,
          sharedContext
        )
  if (page.category !== undefined && (!isPosts || !category)) {
    return undefined
  }
  const isOn =
    locale === null
      ? ""
      : `and not exists (
           select 1 from storefront_studio_entry_locale l
           where l.entry_id = e.id and l.locale = ? and not l.is_enabled
             and l.deleted_at is null
         )`
  const from = `from storefront_studio_entry e
    ${
      isPosts
        ? `join storefront_studio_post p
             on p.entry_id = e.id and p.deleted_at is null`
        : ""
    }
    where e.type = ? and e.published_at is not null and e.deleted_at is null
      and ${isInChannels(channelIds)} ${isOn}
      ${
        category
          ? `and exists (
               select 1 from storefront_studio_post_in_category c
               where c.entry_id = e.id and c.category_id = ?
                 and c.deleted_at is null
             )`
          : ""
      }`
  const values = [
    type,
    ...channelIds,
    ...(locale === null ? [] : [locale]),
    ...(category ? [category.id] : []),
  ]
  const [{ count }] = await read<{ count: string }>(
    `select count(*) as count ${from}`,
    values,
    sharedContext
  )
  const found = await read<{ id: string }>(
    `select e.id ${from}
     order by ${isPosts ? "p.date" : "e.published_at"} desc, e.id desc
     limit ? offset ?`,
    [...values, page.limit, page.offset],
    sharedContext
  )

  const ids = found.map(({ id }) => id)
  const entries = await internals.service.listStorefrontStudioEntries(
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
  const rowsByEntry = new Map<unknown, LiveRows>(
    ids.map((id) => [
      id,
      Object.fromEntries(
        shown.map((model): [string, LiveRow[]] => [model, []])
      ),
    ])
  )
  for (const model of shown) {
    const rows = await internals.live.get(model)?.list(
      {
        entry_id: ids,
        ...(model === productModel && productFilter(definition)),
      },
      {},
      sharedContext
    )
    rows?.forEach((row) => rowsByEntry.get(row.entry_id)?.[model].push(row))
  }
  const homepageId = await findHomepageId(channelIds, sharedContext)
  const entryById = new Map(entries.map((entry) => [entry.id, entry]))
  return {
    count: Number(count),
    entries: ids.flatMap((id) => {
      const entry = entryById.get(id)
      const rows = rowsByEntry.get(id)
      const live = entry && rows && toLiveEntry(entry, rows, homepageId, locale)
      return live ?? []
    }),
  }
}

export async function findReachableEntries(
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
     where e.id in (select jsonb_array_elements_text(?::jsonb))
       and e.published_at is not null
       and e.deleted_at is null and ${isInChannels(channelIds)}`,
    // No language has an empty code, so the original finds no row of one.
    [locale ?? "", JSON.stringify(ids), ...channelIds],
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
             and ${isInChannels(channelIds)}
           limit 2`,
          [type, slug, ...channelIds],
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
             and ${isInChannels(channelIds)}
           limit 2`,
          [slug, locale, type, slug, locale, type, ...channelIds],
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
