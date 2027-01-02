import type { MedusaStoreRequest } from "@medusajs/framework/http"
import { entryLink, isRecordKind } from "../../../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import {
  parseAddress,
  wholeAddress,
  type Address,
  type StoredRedirect,
} from "../../../../modules/storefront-studio/domain/redirects"
import { entriesAt, type EntryAddress } from "../../../utils/entries-at"
import { targetsOf } from "../../../utils/link-targets"

type Scope = MedusaStoreRequest["scope"]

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

/** As it can be sent in a header, which takes only ASCII. */
function encoded(url: string): string {
  return /^https?:/i.test(url)
    ? new URL(url).href
    : url.replace(/[^\x21-\x7e]+/g, encodeURIComponent)
}
