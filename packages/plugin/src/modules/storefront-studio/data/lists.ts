import type { Context } from "@medusajs/framework/types"
import {
  contentTypes,
  listsOf,
  type DraftContent,
  type LanguageCounts,
} from "../../../definitions"
import { POST } from "../../../definitions/content-types/post"
import { POST_CATEGORY } from "../../../definitions/content-types/post-category"
import {
  toDraftSummary,
  toEntry,
  type EntryFilters,
  type EntryOrder,
  type EntryMark,
  type EntryStatus,
  type ListedDraft,
  type ListedEntry,
  type RecordEntry,
  type TranslationStatus,
} from "../entries"
import type { LinkedEntry } from "../live"
import { HOMEPAGE } from "../placements"
import { historiesOf } from "./entries"
import { urlsOfImages } from "./images"
import type { Internals } from "./internals"
import { placementsByEntry } from "./placements"
import { addDates, containing, inOneSnapshot, read, textArray } from "./sql"

/* The lists of the admin. */

export async function listEntries(
  internals: Internals,
  filters: EntryFilters,
  page: { order: EntryOrder; offset: number; limit: number },
  locales: string[],
  sharedContext: Context
): Promise<{ entries: ListedEntry[]; count: number }> {
  return await internals.inTransaction(
    (context) => listEntries_(internals, filters, page, locales, context),
    inOneSnapshot(sharedContext)
  )
}

async function listEntries_(
  internals: Internals,
  filters: EntryFilters,
  page: { order: EntryOrder; offset: number; limit: number },
  locales: string[],
  sharedContext: Context
): Promise<{ entries: ListedEntry[]; count: number }> {
  const { conditions, values } = entryConditions(filters, locales)
  const from = draftsWith(conditions)

  const [{ count }] = await read<{ count: string }>(
    `select count(*) as count ${from}`,
    values,
    sharedContext
  )
  const listing = [...contentTypes.values()].flatMap(({ type, listed }) =>
    listed ? [type] : []
  )
  const rows = await read<
    { id: string; type: string; fields: DraftContent["fields"] | null } & Pick<
      ListedDraft,
      "sales_channel_ids" | "item_count"
    >
  >(
    `select e.id, e.type, v.content->'sales_channel_ids' as sales_channel_ids,
       (
         select sum(jsonb_array_length(value))::int
         from jsonb_each(v.content->'fields')
         where jsonb_typeof(value) = 'array'
       ) as item_count,
       case when e.type = any(${textArray(listing)})
         then v.content->'fields' end as fields ${from}
     order by ${sortedBy[page.order]}, v.id desc limit ? offset ?`,
    [...listing, ...values, page.limit, page.offset],
    sharedContext
  )

  const ids = rows.map(({ id }) => id)
  const entries = await internals.service.listStorefrontStudioEntries(
    { id: ids },
    {},
    sharedContext
  )
  const postCounts = await countPosts(
    entries.flatMap(({ id, type }) => (type === POST_CATEGORY ? [id] : [])),
    sharedContext
  )
  const imageIds = new Map(
    rows.flatMap(({ id, type, fields }): [string, string][] => {
      const imageId = listedImageOf(type, fields)
      return imageId ? [[id, imageId]] : []
    })
  )
  const imageUrls = await urlsOfImages([...imageIds.values()], sharedContext)
  const drafts = await internals.service.listStorefrontStudioEntryVersions(
    { entry_id: ids, status: "draft" },
    {
      select: [
        "entry_id",
        "revision",
        "title",
        "slug",
        "updated_at",
        "updated_by",
      ],
    },
    sharedContext
  )
  const histories = await historiesOf(ids, sharedContext)
  const placements = await placementsByEntry(ids, sharedContext)
  const statuses = await translationStatuses(ids, locales, sharedContext)

  const entryById = new Map(entries.map((entry) => [entry.id, entry]))
  const draftById = new Map(drafts.map((draft) => [draft.entry_id, draft]))
  return {
    count: Number(count),
    entries: rows.flatMap(({ id, sales_channel_ids, item_count, fields }) => {
      const entry = entryById.get(id)
      const draft = draftById.get(id)
      const type = contentTypes.get(entry?.type ?? "")
      const listed = type?.listed ?? []
      return entry && draft
        ? [
            {
              ...toEntry(
                entry,
                {
                  ...toDraftSummary(draft),
                  sales_channel_ids,
                  // Chosen entries are a list too, but none of items.
                  item_count:
                    type && listsOf(type).length === 0 ? null : item_count,
                  fields: Object.fromEntries(
                    Object.entries(fields ?? {}).filter(([name]) =>
                      listed.includes(name)
                    )
                  ),
                },
                histories.get(id) ?? {},
                placements.get(id) ?? []
              ),
              translation_status: statuses.get(id) ?? [],
              post_count:
                entry.type === POST_CATEGORY ? (postCounts.get(id) ?? 0) : null,
              image_url: imageUrls.get(imageIds.get(id) ?? "") ?? null,
            },
          ]
        : []
    }),
  }
}

export async function listRecordIds(
  internals: Internals,
  type: string,
  statuses: EntryMark[],
  sharedContext: Context
): Promise<string[]> {
  const { conditions, values } = entryConditions({ type, status: statuses }, [])
  const rows = await read<{ record_id: string }>(
    `select e.record_id ${draftsWith(conditions)} and e.record_id is not null`,
    values,
    sharedContext
  )
  return rows.map(({ record_id }) => record_id)
}

export async function listRecordEntries(
  internals: Internals,
  type: string,
  recordIds: string[],
  locales: string[],
  sharedContext: Context
): Promise<RecordEntry[]> {
  return await internals.inTransaction(
    (context) =>
      listRecordEntries_(internals, type, recordIds, locales, context),
    inOneSnapshot(sharedContext)
  )
}

async function listRecordEntries_(
  internals: Internals,
  type: string,
  recordIds: string[],
  locales: string[],
  sharedContext: Context
): Promise<RecordEntry[]> {
  const { entries } = await listEntries_(
    internals,
    { type, record_id: recordIds },
    { order: "created_at", offset: 0, limit: recordIds.length },
    locales,
    sharedContext
  )
  const ids = entries.map(({ id }) => id)
  // Not the whole content, which has every translation and block.
  const contents = await read<
    { entry_id: string } & Pick<RecordEntry["draft"], "fields" | "block_types">
  >(
    `select entry_id, content->'fields' as fields,
       jsonb_path_query_array(content, '$.blocks[*].type') as block_types
     from storefront_studio_entry_version
     where entry_id = any(${textArray(ids)}) and status = 'draft'
       and deleted_at is null`,
    ids,
    sharedContext
  )
  const contentById = new Map(
    contents.map(({ entry_id, ...content }) => [entry_id, content])
  )
  return entries.flatMap((entry) => {
    const content = contentById.get(entry.id)
    return content ? [{ ...entry, draft: { ...entry.draft, ...content } }] : []
  })
}

export async function findLinkedEntries(
  internals: Internals,
  ids: string[],
  sharedContext: Context
): Promise<LinkedEntry[]> {
  const entries = await read<
    Omit<LinkedEntry, "locales"> & { translations: unknown }
  >(
    `select e.id, e.type, e.published_at is not null as is_live,
            exists (
              select 1 from storefront_studio_placement p
              where p.entry_id = e.id and p.role = ?
                and p.sales_channel_id is null and p.deleted_at is null
            ) as is_homepage,
            case when e.published_at is null then v.title else e.title end
              as title,
            case when e.published_at is null then v.slug
              else coalesce(e.slug, '') end as slug,
            case
              when e.published_at is null
                then nullif(v.content->'sales_channel_ids', 'null')
              when e.all_channels then null
              else (
                select coalesce(
                  jsonb_agg(c.sales_channel_id order by c.sales_channel_id),
                  '[]'
                )
                from storefront_studio_entry_channel c
                where c.entry_id = e.id and c.deleted_at is null
              )
            end as sales_channel_ids,
            case when e.published_at is null
              then v.content->'translations' end as translations
     from storefront_studio_entry e
     join storefront_studio_entry_version v
       on v.entry_id = e.id and v.status = 'draft' and v.deleted_at is null
     where e.id in (select jsonb_array_elements_text(?::jsonb))
       and e.deleted_at is null`,
    [HOMEPAGE, JSON.stringify(ids)],
    sharedContext
  )
  const rows = await internals.service.listStorefrontStudioEntryLocales(
    { entry_id: entries.flatMap(({ id, is_live }) => (is_live ? id : [])) },
    {},
    sharedContext
  )
  return entries.map(({ translations, ...entry }) => ({
    ...entry,
    locales: entry.is_live
      ? rows
          .filter(({ entry_id }) => entry_id === entry.id)
          .map(({ locale, is_enabled, slug }) => ({
            locale,
            is_enabled,
            slug: slug ?? "",
            title: "",
          }))
      : Object.entries(
          (translations ?? {}) as DraftContent["translations"]
        ).map(([locale, { is_enabled, slug, title }]) => ({
          locale,
          is_enabled,
          slug,
          title: title?.value ?? "",
        })),
  }))
}

/** In SQL, a column of the last published version of `v`'s entry. */
const lastPublished = (column: "revision" | "refusal") => `(
  select p.${column} from storefront_studio_entry_version p
  where p.entry_id = v.entry_id and p.status = 'published'
    -- For the index on it, which has only these.
    and p.number is not null and p.deleted_at is null
  order by p.number desc limit 1
)`

/** The conditions in SQL for the entry `e` and its draft `v`, as in `toEntry`. */
const hasStatus: Record<EntryStatus, string> = {
  draft: "e.published_at is null",
  published: `(e.published_at is not null
    and v.revision = ${lastPublished("revision")})`,
  changed: `(e.published_at is not null
    and v.revision is distinct from ${lastPublished("revision")})`,
}

const hasSchedule = (condition: string) => `exists (
  select 1 from storefront_studio_entry_version s
  where s.entry_id = v.entry_id and s.status = 'scheduled'
    and s.deleted_at is null and ${condition}
)`

const isScheduleFailed = `(${hasSchedule("s.refusal is not null")}
  or (e.published_at is not null and ${lastPublished("refusal")} is not null))`

/** In SQL, whether the mark is the one that the entry `e` with its draft `v` has. */
const hasMark = (mark: EntryMark): string =>
  mark === "schedule_failed"
    ? isScheduleFailed
    : mark === "scheduled"
      ? `(${hasSchedule("true")} and not ${isScheduleFailed})`
      : `(${hasStatus[mark]} and not ${hasSchedule("true")} and not ${isScheduleFailed})`

/** In SQL: a post gets its date with its first publish, so that comes last of all. */
const dateOfDraft = `coalesce(nullif(v.content->'fields'->>'date', ''), '9999-12-31')`

const sortedBy: Record<EntryOrder, string> = {
  // Otherwise capitals can come first.
  title: "lower(v.title)",
  "-title": "lower(v.title) desc",
  created_at: "e.created_at",
  "-created_at": "e.created_at desc",
  updated_at: "v.updated_at",
  "-updated_at": "v.updated_at desc",
  date: `${dateOfDraft}, e.created_at`,
  "-date": `${dateOfDraft} desc, e.created_at desc`,
}

/**
 * In SQL, the `TranslationState` of `v`'s entry over these languages, with a
 * place for each of them. The row without a language counts when at least one of
 * them has none of its own. With no language on, nothing is left to translate.
 * `null` for a draft without counts, of which nobody knows.
 */
function translationState(locales: string[]): string {
  return `(
    select case
      when not exists (
        select 1 from storefront_studio_entry_translation counted
        where counted.entry_id = v.entry_id and counted.locale is null
          and counted.deleted_at is null
      ) then null
      when coalesce(bool_and(t.missing = 0 and t.outdated = 0), true) then 'ready'
      when bool_and(t.total > 0 and t.missing = t.total) then 'not_started'
      else 'incomplete'
    end
    from (select ${textArray(locales)} as locales) store
    join storefront_studio_entry_translation t
      on t.entry_id = v.entry_id and t.is_enabled and t.deleted_at is null
        and (t.locale = any(store.locales) or (t.locale is null and (
          select count(*) from storefront_studio_entry_translation named
          where named.entry_id = v.entry_id and named.deleted_at is null
            and named.locale = any(store.locales)
        ) < cardinality(store.locales)))
  )`
}

/** In SQL, each entry `e` with its draft `v` that passes the conditions. */
function draftsWith(conditions: string[]): string {
  return `from storefront_studio_entry_version v
    join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
    where v.status = 'draft' and v.deleted_at is null
      ${conditions.map((condition) => `and ${condition}`).join(" ")}`
}

/** The filters in SQL, for the entry `e` and its draft `v`. */
function entryConditions(
  filters: EntryFilters,
  locales: string[]
): {
  conditions: string[]
  values: string[]
} {
  const conditions: string[] = []
  const values: string[] = []
  const add = (condition: string, ...itsValues: string[]) => {
    conditions.push(condition)
    values.push(...itsValues)
  }
  const {
    type,
    record_id,
    q,
    id,
    role,
    status,
    sales_channel_id,
    category_id,
    translations,
  } = filters
  if (type) {
    add("e.type = ?", type)
  }
  if (record_id) {
    add(`e.record_id = any(${textArray(record_id)})`, ...record_id)
  }
  if (q) {
    const pattern = containing(q)
    add("(v.title ilike ? or v.slug ilike ?)", pattern, pattern)
  }
  if (id) {
    add(`e.id = any(${textArray(id)})`, ...id)
  }
  if (role) {
    add(
      `exists (
        select 1 from storefront_studio_placement p
        where p.entry_id = e.id and p.deleted_at is null
          and p.role = any(${textArray(role)})
      )`,
      ...role
    )
  }
  if (status) {
    add(`(${status.map(hasMark).join(" or ") || "false"})`)
  }
  if (sales_channel_id) {
    // A draft from before there were channels has no key for them, which means
    // all channels, as `null` does.
    add(
      `(coalesce(v.content->'sales_channel_ids', 'null') = 'null'
        or v.content->'sales_channel_ids' @> any(
          select to_jsonb(channel) from unnest(${textArray(sales_channel_id)}) channel
        ))`,
      ...sales_channel_id
    )
  }
  if (category_id) {
    add(
      `(e.type = ? and v.content->'fields'->'categories' @> any(
        select to_jsonb(category) from unnest(${textArray(category_id)}) category
      ))`,
      POST,
      ...category_id
    )
  }
  if (translations) {
    add(
      `${translationState(locales)} = any(${textArray(translations)})`,
      ...locales,
      ...translations
    )
  }
  addDates("e.created_at", filters.created_at, add)
  addDates("v.updated_at", filters.updated_at, add)
  return { conditions, values }
}

/** Each entry's status in these languages, in their order. */
async function translationStatuses(
  entryIds: string[],
  locales: string[],
  sharedContext: Context
): Promise<Map<string, TranslationStatus[]>> {
  if (locales.length === 0) {
    return new Map()
  }
  const rows = await read<{ entry_id: string } & LanguageCounts>(
    `select entry_id, locale, is_enabled, total, missing, outdated
     from storefront_studio_entry_translation
     where entry_id = any(${textArray(entryIds)}) and deleted_at is null
       and (locale is null or locale = any(${textArray(locales)}))`,
    [...entryIds, ...locales],
    sharedContext
  )
  const byEntry = new Map(
    entryIds.map((id) => [id, new Map<string | null, LanguageCounts>()])
  )
  for (const { entry_id, ...counts } of rows) {
    byEntry.get(entry_id)?.set(counts.locale, counts)
  }
  return new Map(
    [...byEntry].map(([id, counts]) => [
      id,
      locales.flatMap((locale) => {
        const found = counts.get(locale) ?? counts.get(null)
        return found ? [{ ...found, locale }] : []
      }),
    ])
  )
}

/** How many drafts of posts are in each of these entries, without those with none. */
async function countPosts(
  ids: string[],
  sharedContext: Context
): Promise<Map<string, number>> {
  if (ids.length === 0) {
    return new Map()
  }
  const counts = await read<{ id: string; count: string }>(
    `select category.id, count(*) as count
     from storefront_studio_entry_version v
     join storefront_studio_entry e
       on e.id = v.entry_id and e.type = ? and e.deleted_at is null
     cross join lateral
       jsonb_array_elements_text(v.content->'fields'->'categories') category(id)
     where v.status = 'draft' and v.deleted_at is null
       and category.id = any(${textArray(ids)})
     group by category.id`,
    [POST, ...ids],
    sharedContext
  )
  return new Map(counts.map(({ id, count }) => [id, Number(count)]))
}

/** The id of the image that the list of a type shows of a draft, if it has one. */
function listedImageOf(
  type: string,
  fields: DraftContent["fields"] | null
): string | undefined {
  const definition = contentTypes.get(type)
  const name = definition?.listed?.find(
    (listed) => definition.fields[listed]?.kind === "image"
  )
  const value = name === undefined ? undefined : fields?.[name]
  return typeof value === "string" && value !== "" ? value : undefined
}
