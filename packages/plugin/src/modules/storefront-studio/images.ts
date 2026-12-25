import type { InferTypeOf } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import type { ImageType } from "../../images/formats"
import type { DateFilter } from "./entries"
import type { StorefrontStudioImage } from "./models"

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
  created_at: string
  /** A user's id. `null` when an API key or other code uploaded it. */
  created_by: string | null
}

/** One that is read alone. */
export type ImageWithTranslations = Image & {
  /** The alt text in each language of the store. `""` where there is none. */
  translations: Record<string, string>
}

export function toImage(row: ImageRow): Image {
  return {
    id: row.id,
    url: row.url,
    name: row.name,
    type: row.type,
    size: row.size,
    width: row.width,
    height: row.height,
    alt: row.alt,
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
