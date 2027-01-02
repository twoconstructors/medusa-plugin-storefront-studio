import type { InferTypeOf } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import type { RecordIds } from "../../../definitions"
import type { ImageType } from "../../../images/formats"
import type { DateFilter } from "./entries"
import type { LocaleAddress } from "./live"
import type { StorefrontStudioImage } from "../models"
import type { PlacementSummary } from "./placements"

/** What a list is sorted by, in Medusa's form: `-` is for descending. */
export const imageOrders = [
  "name",
  "-name",
  "created_at",
  "-created_at",
] as const
export type ImageOrder = (typeof imageOrders)[number]

/** An image has to pass every filter that is there. */
export type ImageFilters = {
  /** Looked for in the name. */
  q?: string
  type?: ImageType[]
  created_at?: DateFilter
  /** Whether a draft names it, or an entry that is live. */
  is_used?: boolean
}

export const IMAGE_ID_PREFIX = "sfimage"

export type ImageRow = InferTypeOf<typeof StorefrontStudioImage>

/** What an editor can change of an image, besides its translations. */
export type ImageColumns = Partial<Pick<ImageRow, "name" | "alt">>

/** An image that is about to be added. Its file is stored already. */
export type NewImage = Pick<
  ImageRow,
  | "id"
  | "file_id"
  | "url"
  | "name"
  | "type"
  | "size"
  | "width"
  | "height"
  | "created_by"
>

export type Image = {
  id: string
  url: string
  name: string
  type: string
  /** In bytes. */
  size: number
  width: number | null
  height: number | null
  /** In the original language. */
  alt: string
  /** The entries that use it, in the draft or live. */
  usage_count: number
  created_at: string
  /** A user's id. `null` when an API key or other code uploaded it. */
  created_by: string | null
}

/**
 * An entry that names an image, with the title of its draft. One that describes a
 * record of Medusa has `""` there, and the record's id, with which the admin routes
 * look up its name. A set of site settings has no title either, and its placement
 * says which sales channel it is for.
 */
export type ImageEntry = RecordIds & {
  id: string
  type: string
  title: string
  placements: PlacementSummary[]
}

/** An entry that is live with an image, with its addresses as an event has them. */
export type LiveImageEntry = RecordIds & {
  id: string
  type: string
  /** `null` for one that describes a record of Medusa. */
  slug: string | null
  locales: LocaleAddress[]
}

export type ImageUse = {
  /** An image that has some of these cannot be deleted. */
  used_in: ImageEntry[]
  /** Those of which only earlier versions name it, and how many of them. */
  earlier_versions: (ImageEntry & { count: number })[]
}

/** One that is read alone. */
export type ImageDetails = Image & ImageUse

export type ImageWithTranslations = ImageDetails & {
  /** The alt text in each language of the store. `""` where there is none. */
  translations: Record<string, string>
}

export function toImageDetails(row: ImageRow, use: ImageUse): ImageDetails {
  return { ...toImage(row, use.used_in.length), ...use }
}

export function toImage(row: ImageRow, usageCount: number): Image {
  return {
    id: row.id,
    url: row.url,
    name: row.name,
    type: row.type,
    size: row.size,
    width: row.width,
    height: row.height,
    alt: row.alt,
    usage_count: usageCount,
    created_at: new Date(row.created_at).toISOString(),
    created_by: row.created_by,
  }
}

export function imageNotFound(id: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    `There is no image with the id "${id}".`
  )
}
