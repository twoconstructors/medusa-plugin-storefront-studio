import type {
  Entry,
  EntrySummary,
  Image,
  Item,
  PageFields,
  PreviewEntry,
} from "medusa-storefront-studio-react"
import { cache } from "react"
import { getEntry, getLive, localeQuery } from "./content"

/** The name of the type in the store's `medusa-config.ts`. */
export const SHOP = "shop_location"

/** The fields that the store gave this type there. */
export type ShopFields = PageFields & {
  address: string
  phone: string
  photo: Image | null
  summary: string
  /** A day such as `2020-03-15`. */
  opened_on: string | null
  hours: Item<{ days: string; hours: string }>[]
}

export type Shop = Entry<ShopFields>
export type PreviewShop = PreviewEntry<ShopFields> & { type: typeof SHOP }

/** `null` when there is none. Asked once for each request and language. */
export const getShop = cache((slug: string, locale: string) =>
  getEntry<Shop>(
    `entries/${SHOP}/${encodeURIComponent(slug)}${localeQuery(locale)}`
  )
)

/** As many as one answer can have, the newest first. They come without their blocks. */
export const getShops = cache(
  async (locale: string): Promise<EntrySummary<ShopFields>[]> => {
    const query = new URLSearchParams({
      limit: "100",
      ...(locale !== "" && { locale }),
    })
    const answer = await getLive<{ entries: EntrySummary<ShopFields>[] }>(
      `entries/${SHOP}?${query}`
    )
    return answer?.entries ?? []
  }
)

/**
 * A day as visitors write it. It has no time and no time zone, so it is read and
 * written in the same one, or it would be the day before for some.
 */
export const dayText = (day: string, locale: string): string =>
  new Intl.DateTimeFormat(locale || "en", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`))
