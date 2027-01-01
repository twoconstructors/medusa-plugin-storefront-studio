import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { entryLink, isRecordKind } from "../../../../definitions"
import { isValidSlug } from "../../../../definitions/slug"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import {
  parseAddress,
  wholeAddress,
  type Address,
  type StoredRedirect,
} from "../../../../modules/storefront-studio/redirects"
import { targetsOf } from "../../../utils/link-targets"

type Scope = MedusaStoreRequest["scope"]

/** What an entry has as its own in an address. */
type EntryAddress = { type: string; slug: string }

export type StoreRedirect = {
  url: string
  /** Whether an editor typed `url`, so that it is meant exactly as it is. */
  is_typed: boolean
}

/**
 * Where a visitor of these channels who opened the address is sent: by a redirect
 * that an editor typed, or else to the entry that had the address before. Nowhere
 * when an entry is live there.
 */
export async function findRedirect(
  scope: Scope,
  address: Address,
  channelIds: string[],
  locale: string | null
): Promise<StoreRedirect | undefined> {
  const service = scope.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const [closest, ...others] = entriesAt(address.path, await service.getPaths())
  // Only the closest: a page at `/blog/care` is hidden by the posts there, and the
  // storefront, which asks, shows nothing.
  if (
    closest &&
    !isRecordKind(closest.type) &&
    (await service.isLiveAt(closest.type, closest.slug, channelIds, locale))
  ) {
    return undefined
  }
  const redirect = await service.findRedirectFrom(address, channelIds)
  const typed =
    redirect && (await leadsTo(scope, redirect, address, channelIds, locale))
  if (typed) {
    return typed
  }
  for (const entry of closest ? [closest, ...others] : []) {
    if (isRecordKind(entry.type)) {
      continue
    }
    const url = await movedTo(scope, entry, channelIds, locale)
    if (url !== undefined) {
      return { url, is_typed: false }
    }
  }
  return undefined
}

/** Where the entry is now that had this address before, as a link to it has it. */
export async function movedTo(
  scope: Scope,
  { type, slug }: EntryAddress,
  channelIds: string[],
  locale: string | null
): Promise<string | undefined> {
  const id = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findMovedEntryId(type, slug, channelIds, locale)
  return id === undefined
    ? undefined
    : await urlOf(scope, entryLink(type, id), channelIds, locale)
}

/** `undefined` for a target that the visitor cannot reach. */
async function leadsTo(
  scope: Scope,
  { url, reference, reference_id }: StoredRedirect,
  address: Address,
  channelIds: string[],
  locale: string | null
): Promise<StoreRedirect | undefined> {
  if (url !== null) {
    return { url: encoded(url), is_typed: true }
  }
  if (reference === null || reference_id === null) {
    return undefined
  }
  const link = entryLink(reference, reference_id)
  const target = await urlOf(scope, link, channelIds, locale)
  // The storefront has nothing there, although the target is there by now.
  const isHere =
    target !== undefined &&
    parseAddress(target)?.path === address.path
  return target === undefined || isHere
    ? undefined
    : { url: target, is_typed: false }
}

async function urlOf(
  scope: Scope,
  link: string,
  channelIds: string[],
  locale: string | null
): Promise<string | undefined> {
  const targets = await targetsOf(scope, [link], channelIds, locale, null)
  return targets.get(link)?.url
}

/**
 * What would be at a path, by the option `paths`: `/blog/care` is that of the post
 * `care`, and of the page `blog/care`. The one whose path says the most is the first.
 * For a kind of Medusa's records, `slug` is the handle.
 */
export function entriesAt(
  path: string,
  paths: Record<string, string>
): EntryAddress[] {
  return Object.entries(paths)
    .map(([type, pattern]) => ({
      type,
      parts: (parseAddress(pattern)?.path ?? "").split(/:(?:slug|handle)/),
    }))
    .sort((a, b) => b.parts.join("").length - a.parts.join("").length)
    .flatMap(({ type, parts }) => {
      const [start, ...others] = parts.map((text) =>
        text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      )
      if (others.length === 0) {
        return []
      }
      const one = isRecordKind(type) ? "[^/]+" : ".+"
      const matcher = new RegExp(`^${start}(${one})${others.join("\\1")}$`)
      const slug = matcher.exec(path)?.[1]
      return slug !== undefined && (isRecordKind(type) || isValidSlug(slug))
        ? [{ type, slug }]
        : []
    })
}

/** As it can be sent in a header, which takes only ASCII. */
function encoded(url: string): string {
  return /^https?:/i.test(url)
    ? new URL(url).href
    : url.replace(/[^\x21-\x7e]+/g, encodeURIComponent)
}
