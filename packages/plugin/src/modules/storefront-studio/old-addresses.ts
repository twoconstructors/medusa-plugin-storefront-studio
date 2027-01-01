import { addressIn, type Addresses } from "./live"

/** An address that an entry had, as the admin routes return it. */
export type OldAddress = {
  /** `null` for the original's, which counts in every language. */
  locale: string | null
  slug: string
  stopped_at: string
}

/** Its row. One without an id gets a new one. */
export type OldAddressRow = Omit<OldAddress, "stopped_at"> & {
  id?: string
  stopped_at: Date | string
}

/** The addresses of an entry that is not live. */
export const NO_ADDRESSES: Addresses = { slug: null, translations: {} }

/**
 * The old addresses of an entry whose live ones change from `previous` to `now`.
 * It compares whole addresses, whatever made them change.
 */
export function nextOldAddresses(
  rows: OldAddressRow[],
  previous: Addresses,
  now: Addresses,
  stoppedAt: Date | string
): OldAddressRow[] {
  const stopped = stoppedAddresses(previous, now)
  return [
    ...rows.filter(
      (row) =>
        !isSameIn(row, now) &&
        !stopped.some((address) => keyOf(address) === keyOf(row))
    ),
    ...stopped.map((address) => ({ ...address, stopped_at: stoppedAt })),
  ]
}

/**
 * What no longer leads to the entry: the original's address, and that of each
 * language that has one of its own now or had one. In every other language it is
 * the original's, before and after.
 */
function stoppedAddresses(
  previous: Addresses,
  now: Addresses
): Pick<OldAddressRow, "locale" | "slug">[] {
  const locales = [previous, now].flatMap(({ translations }) =>
    Object.keys(translations).filter((locale) => translations[locale]?.slug)
  )
  return [null, ...new Set(locales)].flatMap((locale) => {
    const slug = locale === null ? previous.slug : addressIn(previous, locale)
    return slug && !isSameIn({ locale, slug }, now) ? [{ locale, slug }] : []
  })
}

/** Whether the entry has the address in that language. */
const isSameIn = (
  { locale, slug }: Pick<OldAddressRow, "locale" | "slug">,
  addresses: Addresses
): boolean =>
  slug === (locale === null ? addresses.slug : addressIn(addresses, locale))

/** No language has a space in its code, and no address has one. */
export const keyOf = ({
  locale,
  slug,
}: Pick<OldAddressRow, "locale" | "slug">): string => `${locale ?? ""} ${slug}`

/** The last one first. */
export const toOldAddresses = (rows: OldAddressRow[]): OldAddress[] =>
  rows
    .map(({ locale, slug, stopped_at }) => ({
      locale,
      slug,
      stopped_at: new Date(stopped_at).toISOString(),
    }))
    .sort(
      (a, b) =>
        b.stopped_at.localeCompare(a.stopped_at) ||
        keyOf(a).localeCompare(keyOf(b))
    )
