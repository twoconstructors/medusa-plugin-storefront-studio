import type { InferTypeOf } from "@medusajs/framework/types"
import type { DraftBlock, FieldValues } from "../../definitions"
import type {
  StorefrontStudioEntry,
  StorefrontStudioEntryVersion,
} from "./models"

/** `changed` is live, with a draft that differs from what is live. */
export type EntryStatus = "draft" | "published" | "changed"

export type DraftSummary = {
  revision: number
  title: string
  slug: string
  saved_at: string
  /** A user's id. `null` when an API key or other code saved it. */
  saved_by: string | null
}

export type Draft = DraftSummary & {
  fields: FieldValues
  blocks: DraftBlock[]
}

export type EntryWith<DraftForm> = {
  id: string
  type: string
  status: EntryStatus
  published_at: string | null
  draft: DraftForm
}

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
}

export type Version = VersionSummary & {
  fields: FieldValues
  blocks: DraftBlock[]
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
  const { fields, blocks } = version.content
  return { ...toDraftSummary(version), fields, blocks }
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
  }
}

export function toVersion(version: VersionRow): Version {
  const { fields, blocks } = version.content
  return { ...toVersionSummary(version), fields, blocks }
}

/** `publishedRevision` is the draft revision that the live version came from. */
export function toEntry<DraftForm extends DraftSummary>(
  entry: EntryRow,
  draft: DraftForm,
  publishedRevision: number | undefined
): EntryWith<DraftForm> {
  // Missing, not `null`, on a row that was created in the same transaction.
  const publishedAt = entry.published_at ?? null
  return {
    id: entry.id,
    type: entry.type,
    status:
      publishedAt === null
        ? "draft"
        : draft.revision === publishedRevision
          ? "published"
          : "changed",
    published_at: publishedAt && new Date(publishedAt).toISOString(),
    draft,
  }
}
