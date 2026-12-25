import { useQuery } from "@tanstack/react-query"
import { ENTRIES, QUERY_KEY, type EntryList } from "./entries"
import { sdk } from "./sdk"

const HOMEPAGE = "homepage"
const PLACEMENTS = "/admin/content/placements"
/** The most that one request gives, of placements and of entries. */
const LIMIT = 100

/** The page that a sales channel shows, or the default with a `null` channel. */
export type Homepage = {
  id: string
  sales_channel_id: string | null
  entry_id: string
  /** As visitors see it, or the draft's when the page is offline. */
  title: string
  /** `null` when the page is offline. */
  slug: string | null
}

type Placement = {
  id: string
  role: string
  sales_channel_id: string | null
  entry_id: string
}

/** Which of an entry's placements are homepages. */
export const isHomepage = ({ role }: { role: string }) => role === HOMEPAGE

/** What the homepages are now, and where this page can be one. */
export const useHomepages = (entryId: string) =>
  useQuery({
    queryKey: [QUERY_KEY, "homepages", entryId],
    queryFn: async () => {
      const [homepages, liveChannelIds] = await Promise.all([
        listHomepages(),
        findLiveChannels(entryId),
      ])
      return { homepages, liveChannelIds }
    },
    // Never what an earlier dialog has seen.
    staleTime: 0,
    gcTime: 0,
    // Without a connection, an error now and not a wait until there is one.
    networkMode: "always",
  })

/** Which page is the homepage of each sales channel that has its own, and which the default. */
export async function listHomepagePlacements(): Promise<Placement[]> {
  const found: Placement[] = []
  for (let offset = 0; ; offset += LIMIT) {
    const { placements, count } = await sdk.client.fetch<{
      placements: Placement[]
      count: number
    }>(PLACEMENTS, { query: { offset, limit: LIMIT } })
    found.push(...placements.filter(isHomepage))
    if (offset + LIMIT >= count) {
      return found
    }
  }
}

async function listHomepages(): Promise<Homepage[]> {
  const placements = await listHomepagePlacements()
  const ids = [...new Set(placements.map(({ entry_id }) => entry_id))]
  const entries: EntryList["entries"] = []
  for (let start = 0; start < ids.length; start += LIMIT) {
    const id = ids.slice(start, start + LIMIT)
    const list = await sdk.client.fetch<EntryList>(ENTRIES, {
      query: { id, limit: LIMIT },
    })
    entries.push(...list.entries)
  }
  return placements.map((placement) => {
    const entry = entries.find(({ id }) => id === placement.entry_id)
    const { title, slug } = entry?.live ?? {
      title: entry?.draft.title ?? "",
      slug: null,
    }
    return { ...placement, title, slug }
  })
}

/**
 * The sales channels that a live page is in, or `null` for all of them. The
 * draft can have others already; the newest version is the one that is live.
 */
export async function findLiveChannels(entryId: string): Promise<string[] | null> {
  const path = `${ENTRIES}/${entryId}/versions`
  const { versions } = await sdk.client.fetch<{
    versions: { number: number }[]
  }>(path, { query: { limit: 1 } })
  if (versions.length === 0) {
    return []
  }
  const { version } = await sdk.client.fetch<{
    version: { sales_channel_ids: string[] | null }
  }>(`${path}/${versions[0].number}`)
  return version.sales_channel_ids
}

/** Changes at once what visitors see. A `null` channel is the default. */
export const setHomepage = (channelId: string | null, entryId: string) =>
  sdk.client.fetch(PLACEMENTS, {
    method: "POST",
    body: { role: HOMEPAGE, sales_channel_id: channelId, entry_id: entryId },
  })

/** Removes a sales channel's own homepage, so that the default takes over. */
export const removeHomepage = (id: string) =>
  sdk.client.fetch(`${PLACEMENTS}/${id}`, { method: "DELETE" })
