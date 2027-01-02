import type { InferTypeOf } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { isStorableText } from "../../../definitions/storable-text"
import type { RedirectError } from "./errors"
import type { StorefrontStudioRedirect } from "../models"
import type { Storefront } from "./options"

export const REDIRECT_ID_PREFIX = "sfredirect"

/** With a channel's id, this fits in the 2,704 bytes of a PostgreSQL index entry. */
export const MAX_ADDRESS_BYTES = 2000

/** An address of a storefront, in the form in which two can be compared. */
export type Address = {
  path: string
  /** The parameters, sorted, or `""`. */
  query: string
}

/** Where a redirect leads: to a target, or to a typed address. */
export type RedirectTarget =
  | { reference: string; reference_id: string; url: null }
  | { reference: null; reference_id: null; url: string }

/** A redirect that was checked, except against the others. */
export type NewRedirect = Address &
  RedirectTarget & { sales_channel_id: string | null }

/** What was sent of a redirect, checked in the same way. */
export type RedirectChange = { id: string } & Partial<NewRedirect>

export type RedirectRow = InferTypeOf<typeof StorefrontStudioRedirect>

/** A redirect as an admin reads it. */
export type Redirect = {
  id: string
  /** The whole old address, with what is after the `?`. */
  path: string
  reference: string | null
  reference_id: string | null
  url: string | null
  sales_channel_id: string | null
  created_at: string
  updated_at: string
}

/** The columns that tell redirects apart, and where they lead. */
export type StoredRedirect = Address &
  Pick<RedirectRow, "id" | "reference" | "reference_id" | "url"> & {
    sales_channel_id: string | null
  }

/** A redirect as it was before a change. A workflow turns its times into texts. */
export type PreviousRedirect = StoredRedirect & {
  created_at: Date | string
  updated_at: Date | string
}

/** What a list is sorted by, in Medusa's form: `-` is for descending. */
export const redirectOrders = [
  "path",
  "-path",
  "created_at",
  "-created_at",
] as const
export type RedirectOrder = (typeof redirectOrders)[number]

/** In the filter by what redirects lead to: a typed address. No type can be called so. */
export const TYPED_ADDRESS = "address"

/** A redirect has to pass every filter that is there. */
export type RedirectFilters = {
  /** Looked for in the old address and in the typed one. */
  q?: string
  /** Does not find one for all channels. */
  sales_channel_id?: string[]
  /** The kinds of their targets, or `TYPED_ADDRESS`. */
  reference?: string[]
}

export const wholeAddress = ({ path, query }: Address): string =>
  query === "" ? path : `${path}?${query}`

export const toRedirect = (row: RedirectRow | PreviousRedirect): Redirect => ({
  id: row.id,
  path: wholeAddress(row),
  // Missing, not `null`, on a row that was just created.
  reference: row.reference ?? null,
  reference_id: row.reference_id ?? null,
  url: row.url ?? null,
  sales_channel_id: row.sales_channel_id ?? null,
  created_at: new Date(row.created_at).toISOString(),
  updated_at: new Date(row.updated_at).toISOString(),
})

export function redirectNotFound(id: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_FOUND,
    `There is no redirect with the id "${id}".`
  )
}

/**
 * The address that a text names, such as `/shop/towel.html?id=12`, or `null` when no
 * browser could ask a storefront for it. All ways to write one address give the same:
 * with and without a slash at the end, encoded or not, and with its parameters in
 * any order.
 */
export function parseAddress(text: string): Address | null {
  const address = text.trim()
  // A browser reads "\" as "/", and never sends what is after a "#".
  if (
    !/^\/(?!\/)/.test(address) ||
    /[\u0000-\u001f\u007f\\#]/.test(address) ||
    !isStorableText(address)
  ) {
    return null
  }
  const [, path = "", query = ""] = /^([^?]*)(?:\?(.*))?$/.exec(address) ?? []
  const parts = path.split("/").map(canonical)
  // A browser resolves them before it asks.
  if (parts.some((part) => part === "." || part === "..")) {
    return null
  }
  return {
    path: parts.join("/").replace(/\/+$/, "") || "/",
    query: parametersOf(query).join("&"),
  }
}

/** Sorted, each once. One with an empty value is the same as one without any. */
function parametersOf(query: string): string[] {
  const parameters = query.split("&").map((parameter) => {
    const [name = "", ...value] = parameter
      // As forms write a space.
      .replace(/\+/g, "%20")
      .split("=")
    const text = canonical(value.join("="))
    return canonical(name) + (text && `=${text}`)
  })
  return [...new Set(parameters)].filter(Boolean).sort()
}

/** What stands for itself. The rest is encoded, or could be read as something else. */
const PLAIN = /^[\p{L}\p{M}\p{N}\-._~!$'()*,;:@]$/u

/** The bytes of one character in UTF-8, or else one byte, or what is not encoded. */
const ENCODED_OR_PLAIN =
  /%[cd][0-9a-f]%[89ab][0-9a-f]|%e[0-9a-f](?:%[89ab][0-9a-f]){2}|%f[0-7](?:%[89ab][0-9a-f]){3}|%[0-9a-f]{2}|[^]/giu

/**
 * One part of an address, with letters of any language as they are, so that an
 * editor can read it, and everything else encoded. Bytes that are no text in UTF-8,
 * as old shops have them, stay as they are.
 */
function canonical(part: string): string {
  return part
    .replace(ENCODED_OR_PLAIN, (token) => {
      if (token.length < 3) {
        return encode(token)
      }
      try {
        return [...decodeURIComponent(token)].map(encode).join("")
      } catch {
        return token.toUpperCase()
      }
    })
    .normalize("NFC")
}

const encode = (character: string): string =>
  PLAIN.test(character) ? character : encodeURIComponent(character)

/**
 * The redirect for a visitor of a channel who asks for an address with this query.
 * `redirects` are those with its path. Parameters that a redirect does not name,
 * such as those of an advertisement, make no difference. The one that names the most
 * counts, and of two with the same, the channel's own.
 */
export function pickRedirect<Row extends StoredRedirect>(
  redirects: Row[],
  query: string,
  channelId: string | null
): Row | undefined {
  const asked = new Set(query.split("&"))
  const named = (row: Row) => (row.query === "" ? [] : row.query.split("&"))
  const [best] = redirects
    .filter(
      (row) =>
        (row.sales_channel_id === null || row.sales_channel_id === channelId) &&
        named(row).every((parameter) => asked.has(parameter))
    )
    .sort(
      (a, b) =>
        named(b).length - named(a).length ||
        Number(a.sales_channel_id === null) -
          Number(b.sales_channel_id === null) ||
        (a.query < b.query ? -1 : 1)
    )
  return best
}

/**
 * The address of the storefront itself that a redirect leads a visitor of a channel
 * to. `null` for a target and for another site, such as the store's own for other
 * channels.
 */
export function ownAddress(
  url: string | null,
  sites: Site[],
  channelId: string | null
): Address | null {
  if (url === null) {
    return null
  }
  if (url.startsWith("/")) {
    // As a browser does, which also resolves "..".
    const { pathname, search } = new URL(url, "http://storefront")
    return parseAddress(pathname + search)
  }
  const { host, pathname, search } = new URL(url)
  // Without the protocol: a site sends visitors on from http to https.
  const [start] = sites
    .filter(
      ({ sales_channel_ids }) =>
        sales_channel_ids === null ||
        (channelId !== null && sales_channel_ids.includes(channelId))
    )
    .map((site) => new URL(site.url))
    .filter((site) => site.host === host)
    .map((site) => site.pathname.replace(/\/$/, ""))
    .filter((start) => `${pathname}/`.startsWith(`${start}/`))
    .sort((a, b) => b.length - a.length)
  return start === undefined
    ? null
    : parseAddress((pathname.slice(start.length) || "/") + search)
}

/** The paths of `ownAddress`, for the visitors of any channel. */
export function pathsTo(url: string | null, sites: Site[]): string[] {
  const channels = [
    null,
    ...sites.flatMap(({ sales_channel_ids }) => sales_channel_ids ?? []),
  ]
  const paths = (url?.startsWith("/") ? [null] : channels).flatMap(
    (channelId) => ownAddress(url, sites, channelId)?.path ?? []
  )
  return [...new Set(paths)]
}

/** Where redirects lead one after the other, for visitors of each channel. */
export class Ways {
  private readonly byPath = new Map<string, StoredRedirect[]>()
  private readonly channels = new Set<string | null>([null])
  /** By channel and typed address, because reading one takes time. */
  private readonly own = new Map<string, Address | null>()

  constructor(
    redirects: StoredRedirect[],
    private readonly sites: Site[]
  ) {
    redirects.forEach((row) => this.put(row))
    for (const { sales_channel_ids } of sites) {
      sales_channel_ids?.forEach((id) => this.channels.add(id))
    }
  }

  /** Adds a redirect, or puts it in the place of the one with its id and address. */
  put(row: StoredRedirect): void {
    this.channels.add(row.sales_channel_id)
    const others = this.byPath.get(row.path) ?? []
    const index = others.findIndex(({ id }) => id === row.id)
    index < 0 ? others.push(row) : others.splice(index, 1, row)
    this.byPath.set(row.path, others)
  }

  remove({ id, path }: StoredRedirect): void {
    const others = this.byPath.get(path) ?? []
    this.byPath.set(
      path,
      others.filter((row) => row.id !== id)
    )
  }

  /**
   * The redirects on the way from this one, itself first, when a visitor of any of its
   * channels would go around in a circle.
   */
  circleFrom(row: StoredRedirect): StoredRedirect[] | undefined {
    // Sorted, so that the same way is found whatever was read first.
    const channels =
      row.sales_channel_id === null
        ? [null, ...[...this.channels].filter((id) => id !== null).sort()]
        : [row.sales_channel_id]
    for (const channelId of channels) {
      const way = this.wayFrom(row, channelId)
      if (way) {
        return way
      }
    }
    return undefined
  }

  private wayFrom(
    start: StoredRedirect,
    channelId: string | null
  ): StoredRedirect[] | undefined {
    const seen = new Map<string, StoredRedirect>()
    let row: StoredRedirect | undefined = start
    while (row) {
      if (seen.has(row.id)) {
        return [...seen.values()]
      }
      seen.set(row.id, row)
      const next = this.addressOf(row.url, channelId)
      row =
        next === null
          ? undefined
          : pickRedirect(
              this.byPath.get(next.path) ?? [],
              next.query,
              channelId
            )
    }
    return undefined
  }

  private addressOf(url: string | null, channelId: string | null) {
    const key = JSON.stringify([channelId, url])
    const known = this.own.get(key)
    if (known !== undefined) {
      return known
    }
    const address = ownAddress(url, this.sites, channelId)
    this.own.set(key, address)
    return address
  }
}

/** One of the store's own storefronts. */
export type Site = Pick<Storefront, "url" | "sales_channel_ids">

/**
 * What is wrong with the ones of `changed` among all redirects as they are going to
 * be: an address that another one has in the same channel, or had before this
 * change, and a way that leads around in a circle. `index` is the place in `changed`.
 */
export function findConflicts(
  changed: StoredRedirect[],
  before: StoredRedirect[],
  sites: Site[]
): RedirectError[] {
  const changedIds = new Set(changed.map(({ id }) => id))
  const after = [...before.filter(({ id }) => !changedIds.has(id)), ...changed]
  const slots = new Map<string, Set<string>>()
  // Those before too: the database refuses an address that is only about to be free.
  for (const row of [...before, ...after]) {
    const key = addressSlotOf(row)
    slots.set(key, (slots.get(key) ?? new Set()).add(row.id))
  }
  const ways = new Ways(after, sites)

  return changed.flatMap((row, index): RedirectError[] => {
    if ((slots.get(addressSlotOf(row))?.size ?? 0) > 1) {
      return [
        {
          index,
          path: "path",
          code: "address_in_use",
          message: `There is a redirect from "${wholeAddress(row)}" already for ${row.sales_channel_id === null ? "all sales channels" : "this sales channel"}.`,
        },
      ]
    }
    return ways.circleFrom(row)
      ? [
          {
            index,
            path: "url",
            code: "circle",
            message: `"${row.url}" leads back to "${wholeAddress(row)}", or to another circle of redirects.`,
          },
        ]
      : []
  })
}

/** The address and the channel, which only one redirect can have. */
export const addressSlotOf = ({
  path,
  query,
  sales_channel_id,
}: Pick<StoredRedirect, "path" | "query" | "sales_channel_id">): string =>
  JSON.stringify([path, query, sales_channel_id])
