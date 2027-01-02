import type { InferTypeOf } from "@medusajs/framework/types"
import {
  contentTypes,
  toRecordIds,
  type DraftContent,
  type LanguageCounts,
  type RecordIds,
  type StoredContent,
} from "../../../definitions"
import type {
  StorefrontStudioEntry,
  StorefrontStudioEntryVersion,
} from "../models"
import type { PlacementSummary } from "./placements"
import { toTimeText, type Refusal, type Schedule } from "./schedule"

/** `changed` is live, with a draft that differs from what is live. */
export const entryStatuses = ["draft", "published", "changed"] as const
export type EntryStatus = (typeof entryStatuses)[number]

/**
 * What entries are filtered by, which is the mark that a list shows. Each entry passes
 * one of them: one with a schedule passes `scheduled`, whatever its status is, or
 * `schedule_failed` when that, or the end of what is live, was refused.
 */
export const entryMarks = [
  ...entryStatuses,
  "scheduled",
  "schedule_failed",
] as const
export type EntryMark = (typeof entryMarks)[number]

/** What a list is sorted by, in Medusa's form: `-` is for descending. */
export const entryOrders = [
  "title",
  "-title",
  "created_at",
  "-created_at",
  "updated_at",
  "-updated_at",
  // Of a post, with those without a date as the newest.
  "date",
  "-date",
] as const
export type EntryOrder = (typeof entryOrders)[number]

/**
 * How far an entry's translations are, over the languages that are on for it:
 * all ready, none of them started, or anything between.
 */
export const translationStates = ["ready", "incomplete", "not_started"] as const
export type TranslationState = (typeof translationStates)[number]

/** A time has to pass every comparison that is there. */
export type DateFilter = Partial<Record<"$gte" | "$gt" | "$lte" | "$lt", Date>>

/** An entry has to pass every filter that is there. */
export type EntryFilters = {
  type?: string
  /** The ids of records of Medusa, such as products, that entries describe. */
  record_id?: string[]
  /** Looked for in the draft's title and slug. */
  q?: string
  id?: string[]
  /** Finds the entries with a placement in one of the roles. */
  role?: string[]
  status?: EntryMark[]
  /** Finds the drafts that include one of the channels, or are in all. */
  sales_channel_id?: string[]
  /** Finds the posts whose draft is in one of the categories. */
  category_id?: string[]
  translations?: TranslationState[]
  created_at?: DateFilter
  /** When the draft was last saved. */
  updated_at?: DateFilter
}

export type DraftSummary = {
  revision: number
  title: string
  slug: string
  saved_at: string
  /** A user's id. `null` when an API key or other code saved it. */
  saved_by: string | null
}

export type Draft = DraftSummary & DraftDetails

/** What a list has of a draft. */
export type ListedDraft = DraftSummary &
  Pick<DraftContent, "sales_channel_ids"> & {
    /** Of the lists that the entry itself has. `null` for a type without one. */
    item_count: number | null
    /** Only those of the type's own fields that its list shows. */
    fields: Partial<DraftContent["fields"]>
  }

type DraftDetails = Pick<
  DraftContent,
  "sales_channel_ids" | "fields" | "translations" | "blocks"
>

export type EntryWith<DraftForm> = RecordIds & {
  id: string
  type: string
  status: EntryStatus
  created_at: string
  published_at: string | null
  /** When what is live goes offline. `null` for never, and when it is not live. */
  ends_at: string | null
  /** Why it did not go offline at that time. It is not tried again. */
  end_refusal: Refusal | null
  /** What goes live later. */
  scheduled: Schedule | null
  /** What visitors see, in the original. `null` when it is not live. */
  live: { title: string; slug: string } | null
  /** Where the entry is in use, such as the homepage of a sales channel. */
  placements: PlacementSummary[]
  draft: DraftForm
}

export type ListedEntry = EntryWith<ListedDraft> & {
  /** For each language that the store has now, besides the original's. */
  translation_status: TranslationStatus[]
  /** Of a category of posts: how many drafts are in it. `null` for other types. */
  post_count: number | null
  /**
   * The address of the first image among the fields that the list of the type shows, such
   * as the cover of a post. `null` without one.
   */
  image_url: string | null
}

/**
 * An entry that describes a record of Medusa, such as a product, with what a
 * summary of it shows: the original of its own fields, and which blocks it has.
 */
export type RecordEntry = Omit<ListedEntry, "draft"> & {
  draft: Omit<ListedDraft, "fields"> &
    Pick<DraftContent, "fields"> & {
      /** The type of each block, in order. */
      block_types: string[]
    }
}

/** The texts of a draft in a language of the store. */
export type TranslationStatus = LanguageCounts & { locale: string }

/** A version that was published. */
export type VersionSummary = {
  number: number
  /** The draft's revision that was published. */
  revision: number
  title: string
  slug: string
  published_at: string
  /** A user's id. `null` when an API key or other code published it. */
  published_by: string | null
  /** The time that it was scheduled for. `null` when it was published by hand. */
  starts_at: string | null
}

export type Version = VersionSummary & DraftDetails

/** A draft or a published version, for its preview. */
export type PreviewVersion = RecordIds & {
  /** The entry's. */
  id: string
  type: string
  /** When this version was published. For a draft, when the live one was. */
  published_at: string | null
  /** Of the channel that the answer is for, or the default one for several. */
  is_homepage: boolean
  content: DraftContent
}

export type EntryRow = InferTypeOf<typeof StorefrontStudioEntry>
export type VersionRow = InferTypeOf<typeof StorefrontStudioEntryVersion>

export function toDraftSummary(
  version: Omit<VersionRow, "content">
): DraftSummary {
  return {
    revision: version.revision,
    title: version.title,
    slug: version.slug,
    saved_at: new Date(version.updated_at).toISOString(),
    saved_by: version.updated_by,
  }
}

export function toDraft(version: VersionRow): Draft {
  return { ...toDraftSummary(version), ...toDetails(version.content) }
}

function toDetails({
  sales_channel_ids = null,
  fields,
  translations = {},
  blocks,
}: StoredContent): DraftDetails {
  return {
    sales_channel_ids,
    fields,
    translations,
    blocks: blocks.map((block) => ({
      ...block,
      translations: block.translations ?? {},
    })),
  }
}

export function toVersionSummary(
  version: Omit<VersionRow, "content">
): VersionSummary {
  return {
    // Only a draft has none.
    number: version.number ?? 0,
    revision: version.revision,
    title: version.title,
    slug: version.slug,
    published_at: new Date(version.created_at).toISOString(),
    published_by: version.created_by,
    starts_at: toTimeText(version.starts_at),
  }
}

export function toVersion(version: VersionRow): Version {
  return { ...toVersionSummary(version), ...toDetails(version.content) }
}

/** Of an entry's row, in which it is missing when it was only just created. */
export function recordIdsOf({
  type,
  record_id,
}: Pick<EntryRow, "type"> & { record_id?: string | null }): RecordIds {
  return toRecordIds(contentTypes.get(type)?.record, record_id ?? null)
}

/** What an entry has of its other versions than the draft. */
export type EntryHistory = {
  /** The draft revision that the last published version came from. */
  revision?: number
  /** Of that version. They count only while it is live. */
  ends_at?: string | null
  end_refusal?: Refusal | null
  scheduled?: Schedule | null
}

export function toEntry<DraftForm extends DraftSummary>(
  entry: EntryRow,
  draft: DraftForm,
  { revision, ends_at, end_refusal, scheduled }: EntryHistory,
  placements: PlacementSummary[]
): EntryWith<DraftForm> {
  // Missing, not `null`, on a row that was created in the same transaction.
  const publishedAt = entry.published_at ?? null
  return {
    id: entry.id,
    type: entry.type,
    ...recordIdsOf(entry),
    status:
      publishedAt === null
        ? "draft"
        : draft.revision === revision
          ? "published"
          : "changed",
    created_at: new Date(entry.created_at).toISOString(),
    published_at: publishedAt && new Date(publishedAt).toISOString(),
    ends_at: (publishedAt && ends_at) || null,
    end_refusal: (publishedAt && end_refusal) || null,
    scheduled: scheduled ?? null,
    live:
      publishedAt === null
        ? null
        : // Both are empty for one that describes a record.
          { title: entry.title, slug: entry.slug ?? "" },
    placements,
    draft,
  }
}
