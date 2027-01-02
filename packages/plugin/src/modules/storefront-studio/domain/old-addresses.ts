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
  const all: OldAddressRow[] = [
    ...stoppedAddresses(previous, now).map((address) => ({
      ...address,
      stopped_at: stoppedAt,
    })),
    ...rows,
    // The original's counts in every language. Once it is used again, it is still
    // an old one in those that have another address.
    ...rows
      .filter((row) => row.locale === null && isSameIn(row, now))
      .flatMap(({ slug, stopped_at }) =>
        localesWithOwn(now).map((locale) => ({ locale, slug, stopped_at }))
      ),
    // Of two for one address, the last counts.
  ].sort((a, b) => stoppedAtOf(b) - stoppedAtOf(a))
  const keys = all.map(addressKeyOf)
  return all.filter(
    (row, index) => !isSameIn(row, now) && keys.indexOf(addressKeyOf(row)) === index
  )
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
  const locales = [previous, now].flatMap(localesWithOwn)
  return [null, ...new Set(locales)].flatMap((locale) => {
    const slug = locale === null ? previous.slug : addressIn(previous, locale)
    return slug && !isSameIn({ locale, slug }, now) ? [{ locale, slug }] : []
  })
}

/** A workflow turns the dates of what it undoes into texts. */
const stoppedAtOf = ({ stopped_at }: OldAddressRow): number =>
  new Date(stopped_at).getTime()

const localesWithOwn = ({ translations }: Addresses): string[] =>
  Object.keys(translations).filter((locale) => translations[locale]?.slug)

/** Whether the entry has the address in that language. */
const isSameIn = (
  { locale, slug }: Pick<OldAddressRow, "locale" | "slug">,
  addresses: Addresses
): boolean =>
  slug === (locale === null ? addresses.slug : addressIn(addresses, locale))

/** No language has a space in its code, and no address has one. */
export const addressKeyOf = ({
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
        stoppedAtOf(b) - stoppedAtOf(a) ||
        addressKeyOf(a).localeCompare(addressKeyOf(b))
    )
