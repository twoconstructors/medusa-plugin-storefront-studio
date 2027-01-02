import type { Context } from "@medusajs/framework/types"
import {
  contentTypes,
  type ContentError,
  type DraftContent,
} from "../../../definitions"
import type { EntryRow } from "../entries"
import { addressIn, type Addresses } from "../live"
import {
  keyOf,
  nextOldAddresses,
  NO_ADDRESSES,
  toOldAddresses,
  type OldAddress,
  type OldAddressRow,
} from "../old-addresses"
import { lockEntry_ } from "./entries"
import type { Internals } from "./internals"
import { isInChannels, lockKeys, read, textArray } from "./sql"

/* The addresses of entries, those of now and the old ones. */

/** What an entry has, or is about to have, that others cannot have too. */
export type EntryAddresses = { id: string; type: string } & Addresses &
  Pick<DraftContent, "sales_channel_ids">

export async function checkAddresses(
  internals: Internals,
  entry: EntryAddresses,
  sharedContext: Context
): Promise<ContentError[]> {
  const taken = await takenLanguages(entry, sharedContext)
  return taken.map(({ locale, used_by }): ContentError => {
    if (locale === null) {
      return {
        path: "slug",
        code: "slug_in_use",
        message: `The address "${entry.slug}" is already in use.`,
        used_by,
      }
    }
    const message = `The address "${addressIn(entry, locale)}" is already in use in the language "${locale}".`
    return {
      path: `translations.${locale}.slug`,
      code: "slug_in_use",
      message: entry.translations[locale]?.slug
        ? message
        : `${message} Give this language an address of its own.`,
      used_by,
    }
  })
}

/**
 * Replaces the old addresses of a locked entry with what `change` makes of them,
 * and returns what they were. An entry of a type without addresses has none.
 */
export async function changeOldAddresses_(
  internals: Internals,
  { id, type }: Pick<EntryRow, "id" | "type">,
  change: (rows: OldAddressRow[]) => OldAddressRow[],
  sharedContext: Context
): Promise<OldAddressRow[]> {
  if (!contentTypes.get(type)?.isAddressed) {
    return []
  }
  const rows = await readOldAddresses(id, sharedContext)
  const next = change(rows)
  const kept = new Set(next.map((row) => row.id))
  const removed = rows.flatMap((row) =>
    row.id !== undefined && !kept.has(row.id) ? [row.id] : []
  )
  const known = new Set(rows.map((row) => row.id))
  const added = next.filter((row) => row.id === undefined || !known.has(row.id))
  if (removed.length > 0) {
    await internals.oldAddresses.delete(removed, sharedContext)
  }
  if (added.length > 0) {
    await internals.oldAddresses.create(
      added.map((row) => ({
        ...row,
        entry_id: id,
        // A workflow turns the dates of what it undoes into texts.
        stopped_at: new Date(row.stopped_at),
      })),
      sharedContext
    )
  }
  return rows
}

export async function listOldAddresses(
  internals: Internals,
  entryId: string,
  sharedContext: Context
): Promise<OldAddress[]> {
  return toOldAddresses(await readOldAddresses(entryId, sharedContext))
}

export async function fillOldAddresses(
  internals: Internals,
  after: string | null,
  sharedContext: Context
): Promise<string | null> {
  return await internals.inTransaction(
    (context) => fillOldAddresses_(internals, after, context),
    sharedContext
  )
}

async function fillOldAddresses_(
  internals: Internals,
  after: string | null,
  sharedContext: Context
): Promise<string | null> {
  const [next] = await read<{ id: string }>(
    `select id from storefront_studio_entry
     where id > ? and deleted_at is null order by id limit 1`,
    [after ?? ""],
    sharedContext
  )
  if (!next) {
    return null
  }
  const { id } = next
  // Not in the query above, which would find none when this one is deleted
  // while it waits, and the rest would be left out.
  await lockEntry_(internals, id, sharedContext)
  // Read after the lock, so this is what the last change left.
  const [entry] = await read<
    Pick<EntryRow, "id" | "type" | "updated_at"> & {
      is_live: boolean
      slug: string | null
      locales: Record<string, string>
    }
  >(
    `select e.id, e.type, e.updated_at, e.published_at is not null as is_live,
       e.slug, coalesce((
         select jsonb_object_agg(l.locale, coalesce(l.slug, ''))
         from storefront_studio_entry_locale l
         where l.entry_id = e.id and l.deleted_at is null
       ), '{}') as locales
     from storefront_studio_entry e where e.id = ?`,
    [id],
    sharedContext
  )
  const versions = await read<{
    created_at: Date | string
    slug: string
    locales: Record<string, string>
  }>(
    `select v.created_at, v.slug, coalesce((
         select jsonb_object_agg(t.key, coalesce(t.value->>'slug', ''))
         from jsonb_each(v.content->'translations') t
       ), '{}') as locales
     from storefront_studio_entry_version v
     where v.entry_id = ? and v.status = 'published' and v.deleted_at is null
     order by v.number`,
    [id],
    sharedContext
  )
  if (!entry || versions.length === 0) {
    return id
  }
  const addresses = ({
    slug,
    locales,
  }: Pick<typeof entry, "slug" | "locales">) => ({
    slug,
    translations: Object.fromEntries(
      Object.entries(locales).map(([locale, slug]) => [locale, { slug }])
    ),
  })
  let rows: OldAddressRow[] = []
  let before: Addresses = NO_ADDRESSES
  for (const version of versions) {
    const now = addresses(version)
    rows = nextOldAddresses(rows, before, now, version.created_at)
    before = now
  }
  rows = nextOldAddresses(
    rows,
    before,
    entry.is_live ? addresses(entry) : NO_ADDRESSES,
    entry.updated_at
  )
  await changeOldAddresses_(
    internals,
    entry,
    (stored) => {
      const known = new Set(stored.map(keyOf))
      return [...stored, ...rows.filter((row) => !known.has(keyOf(row)))]
    },
    sharedContext
  )
  return id
}

export async function findEntriesAt(
  internals: Internals,
  addresses: { type: string; slug: string }[],
  sharedContext: Context
): Promise<{ type: string; slug: string; id: string }[]> {
  if (addresses.length === 0) {
    return []
  }
  return await read<{ type: string; slug: string; id: string }>(
    `select distinct a.type, a.slug, e.id
     from jsonb_to_recordset(?::jsonb) as a(type text, slug text)
     join storefront_studio_entry e
       on e.type = a.type and e.published_at is not null
         and e.deleted_at is null
         and (e.slug = a.slug or exists (
           select 1 from storefront_studio_entry_locale l
           where l.entry_id = e.id and l.slug = a.slug and l.is_enabled
             and l.deleted_at is null
         ))
     order by e.id`,
    [JSON.stringify(addresses)],
    sharedContext
  )
}

async function readOldAddresses(
  entryId: string,
  sharedContext: Context
): Promise<OldAddressRow[]> {
  return await read<OldAddressRow>(
    `select id, locale, slug, stopped_at from storefront_studio_old_address
     where entry_id = ? and deleted_at is null`,
    [entryId],
    sharedContext
  )
}

/**
 * The languages in which another live entry of the type has this one's address
 * in one of the channels, `null` for the original. In a language, an entry has
 * its own address there, or else the original's; whether the language is on, or
 * the store still has it, makes no difference. An entry in all channels shares
 * every channel, so it counts also for a draft that has none yet. Each language
 * comes with one of the entries that have the address there.
 */
export async function takenLanguages(
  { id, type, slug, translations, sales_channel_ids }: EntryAddresses,
  sharedContext: Context
): Promise<
  { locale: string | null; used_by: NonNullable<ContentError["used_by"]> }[]
> {
  const own = Object.entries(translations).flatMap(([locale, translation]) =>
    translation.slug === "" ? [] : [{ locale, slug: translation.slug }]
  )
  // Nobody takes an empty one. An entry that describes a record has only that.
  const original = slug ?? ""
  if (original === "" && own.length === 0) {
    return []
  }
  const locales = own.map(({ locale }) => locale)
  const slugs = own.map((address) => address.slug)
  const rows = await read<{
    locale: string | null
    id: string
    title: string
    channel_ids: string[] | null
  }>(
    `with own as (
       select * from unnest(${textArray(locales)}, ${textArray(slugs)})
         as addresses(locale, slug)
     ), found as (
       -- The same original.
       select null::text as locale, o.id as entry_id
         from storefront_studio_entry o
         where o.type = ? and o.slug = ? and o.deleted_at is null
       union all
       -- This one's own is the other's original, in a language without its own.
       select own.locale, o.id from own
         join storefront_studio_entry o
           on o.type = ? and o.slug = own.slug and o.deleted_at is null
         where not exists (
           select 1 from storefront_studio_entry_locale l
           where l.entry_id = o.id and l.locale = own.locale
             and l.slug is not null and l.deleted_at is null
         )
       union all
       -- Both have it as their own.
       select l.locale, l.entry_id from own
         join storefront_studio_entry_locale l
           on l.slug = own.slug and l.locale = own.locale
             and l.deleted_at is null
       union all
       -- This one's original is the other's own.
       select l.locale, l.entry_id from storefront_studio_entry_locale l
         where l.slug = ? and l.deleted_at is null
           and l.locale not in (select own.locale from own)
     )
     select distinct on (found.locale) found.locale, e.id, e.title,
       case when e.all_channels then null else array(
         select c.sales_channel_id from storefront_studio_entry_channel c
         where c.entry_id = e.id and c.deleted_at is null
         order by c.sales_channel_id
       ) end as channel_ids
     from found
     join storefront_studio_entry e on e.id = found.entry_id
     where e.type = ? and e.id <> ? and e.deleted_at is null
       ${sales_channel_ids ? `and ${isInChannels(sales_channel_ids)}` : ""}
     order by found.locale nulls first, e.published_at, e.id`,
    [
      ...locales,
      ...slugs,
      type,
      original,
      type,
      original,
      type,
      id,
      ...(sales_channel_ids ?? []),
    ],
    sharedContext
  )
  return rows.map(({ locale, id, title, channel_ids }) => ({
    locale,
    used_by: {
      id,
      title,
      sales_channel_ids:
        sales_channel_ids && channel_ids
          ? channel_ids.filter((id) => sales_channel_ids.includes(id))
          : (channel_ids ?? sales_channel_ids),
    },
  }))
}

/**
 * Makes others wait who are about to take or free one of these addresses, in
 * any language: one entry's own can be another one's original.
 */
export async function lockAddresses(
  type: string,
  addresses: Addresses[],
  sharedContext: Context
): Promise<void> {
  const slugs = addresses.flatMap(({ slug, translations }) => [
    slug,
    ...Object.values(translations).map((translation) => translation.slug),
  ])
  await lockKeys(
    slugs.flatMap((slug) =>
      slug ? [`storefront_studio_slug:${type}:${slug}`] : []
    ),
    sharedContext
  )
}
