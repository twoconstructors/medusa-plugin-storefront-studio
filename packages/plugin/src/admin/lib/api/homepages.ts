import { useQuery } from "@tanstack/react-query"
import {
  ENTRIES,
  loadNewestVersion,
  type EntryList,
} from "./entries"
import { listPlacements, PLACEMENTS } from "./placements"
import { placementKeys } from "./query-keys"
import { MOST_AT_ONCE, OPENED, readFrom } from "./request"
import { deleteWithDetails, postWithDetails } from "./sdk"

const HOMEPAGE = "homepage"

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

/** Which of an entry's placements are homepages. */
export const isHomepage = ({ role }: { role: string }) => role === HOMEPAGE

/** What the homepages are now, and where this page can be one. */
export const useHomepages = (entryId: string) =>
  useQuery({
    ...OPENED,
    queryKey: placementKeys.detail(entryId),
    queryFn: async () => {
      const [homepages, liveChannelIds] = await Promise.all([
        listHomepages(),
        findLiveChannels(entryId),
      ])
      return { homepages, liveChannelIds }
    },
  })

/** Which page is the homepage of each sales channel that has its own, and which the default. */
export const listHomepagePlacements = () => listPlacements(HOMEPAGE)

async function listHomepages(): Promise<Homepage[]> {
  const placements = await listHomepagePlacements()
  const ids = [...new Set(placements.map(({ entry_id }) => entry_id))]
  const entries: EntryList["entries"] = []
  for (let start = 0; start < ids.length; start += MOST_AT_ONCE) {
    const id = ids.slice(start, start + MOST_AT_ONCE)
    const list = await readFrom<EntryList>(ENTRIES, {
      id,
      limit: MOST_AT_ONCE,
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
 * draft can have others already.
 */
export async function findLiveChannels(entryId: string): Promise<string[] | null> {
  const version = await loadNewestVersion(entryId)
  return version ? version.sales_channel_ids : []
}

/** Changes at once what visitors see. A `null` channel is the default. */
export const setHomepage = (channelId: string | null, entryId: string) =>
  postWithDetails(PLACEMENTS, {
    role: HOMEPAGE,
    sales_channel_id: channelId,
    entry_id: entryId,
  })

/** Removes a sales channel's own homepage, so that the default takes over. */
export const removeHomepage = (id: string) =>
  deleteWithDetails(`${PLACEMENTS}/${id}`)
