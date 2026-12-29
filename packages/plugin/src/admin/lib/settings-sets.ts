import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import {
  deleteEntry,
  ENTRIES,
  QUERY_KEY,
  readEntry,
  SETTINGS,
  type Entry,
  type EntryList,
} from "./entries"
import {
  isChannelGone,
  SALES_CHANNELS,
  useSalesChannels,
  type SalesChannel,
} from "./sales-channels"
import { postWithDetails, sdk } from "./sdk"
import { settingsChannelOf } from "./sections"
import { isMissing, isRefusal } from "./use-error-text"

/** The site settings of one sales channel, or the default. */
export type SettingsSet = {
  /** Of the entry. */
  id: string
  /** `null` for the default. */
  channelId: string | null
  isLive: boolean
}

/** The most entries that one request gives. */
const LIMIT = 100
/** How long a request may take, in milliseconds. */
const REQUEST_TIMEOUT = 60_000

const SETS = "settings-sets"

/** All sets that there are, also those that were never published. */
export async function loadSettingsSets(): Promise<SettingsSet[]> {
  const sets: SettingsSet[] = []
  for (;;) {
    const { entries, count } = await sdk.client.fetch<EntryList>(ENTRIES, {
      query: { type: SETTINGS, offset: sets.length, limit: LIMIT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    })
    sets.push(
      ...entries.map((entry) => ({
        id: entry.id,
        channelId: settingsChannelOf(entry),
        isLive: entry.status !== "draft",
      }))
    )
    if (entries.length === 0 || sets.length >= count) {
      return sets
    }
  }
}

/**
 * Which sales channels have settings of their own, and what to call them. The names
 * are Medusa's, which a role may not see and which can fail to load: the settings
 * are there all the same.
 */
export function useSettingsSets() {
  const { t } = useTranslation()
  const sets = useQuery({
    queryKey: [QUERY_KEY, SETS],
    queryFn: loadSettingsSets,
    // Someone else can have added one.
    staleTime: 0,
    // Without a connection, an error now and not a wait until there is one.
    networkMode: "always",
  })
  const channels = useSalesChannels()
  const isForbidden = isRefusal(channels.error) && channels.error.status === 403
  /** Why it is not known whose sets there are, if it is not. */
  const problem = !sets.data
    ? ("failed" as const)
    : channels.data
      ? undefined
      : isForbidden
        ? ("forbidden" as const)
        : ("failed" as const)

  /** `undefined` when the channel is gone, or its name is not known. */
  const nameOf = (channelId: string): string | undefined =>
    channels.data?.find(({ id }) => id === channelId)?.name
  const isGone = (channelId: string): boolean =>
    isChannelGone(channels, channelId)

  return {
    sets: sets.data ?? [],
    channels: channels.data ?? [],
    problem,
    isDefaultLive:
      // Nothing is known of the default then, and it is there as a rule.
      !sets.data ||
      sets.data.some(({ channelId, isLive }) => channelId === null && isLive),
    /** Whether all of it was asked for, with or without an answer. */
    isReady: sets.isFetched && (channels.isFetched || channels.isPaused),
    isFetching: sets.isFetching || channels.isFetching,
    refetch: () => Promise.all([sets.refetch(), channels.refetch()]),
    isGone,
    nameOf,
    /** What to call it inside of a sentence. */
    textOf: (channelId: string): string =>
      nameOf(channelId) ?? t("storefrontStudio.settings.sets.thisChannel"),
  }
}

export type SettingsSets = ReturnType<typeof useSettingsSets>

/** Which sales channels a set is for, by what they have of their own. */
export type SettingsUsers = {
  /** Those that have the default, also until their own is published. */
  users: SalesChannel[]
  own: SalesChannel[]
  /** Those of the users whose own set is not published yet. */
  waiting: SalesChannel[]
}

/** Who has the default settings, and who does not. */
export function usersOfDefault(
  sets: SettingsSet[],
  channels: SalesChannel[]
): SettingsUsers {
  const setOf = ({ id }: SalesChannel) =>
    sets.find(({ channelId }) => channelId === id)
  return {
    users: channels.filter((channel) => !setOf(channel)?.isLive),
    own: channels.filter((channel) => setOf(channel)?.isLive),
    waiting: channels.filter((channel) => setOf(channel)?.isLive === false),
  }
}

/** Loads again which sets there are, and whose they can be. */
export const useRefreshSets = () => {
  const client = useQueryClient()
  return () =>
    Promise.all(
      [SETS, SALES_CHANNELS].map((key) =>
        client.invalidateQueries({ queryKey: [QUERY_KEY, key] })
      )
    )
}

/**
 * Gives a sales channel settings of its own: a copy of the default draft, or empty. It
 * gives back those that the channel has when it has some, so it can be repeated.
 */
export const createSettings = async (
  channelId: string,
  isCopy: boolean
): Promise<string> => {
  const { entry } = await postWithDetails<{ entry: Entry }>(
    ENTRIES,
    { type: SETTINGS, sales_channel_id: channelId, copy_default: isCopy },
    AbortSignal.timeout(REQUEST_TIMEOUT)
  )
  return entry.id
}

/**
 * Deletes a channel's own settings for good. Those that are gone already, or whose
 * answer was lost, count as deleted too.
 */
export async function deleteSettings(entry: Entry): Promise<void> {
  try {
    await deleteEntry(entry.id)
  } catch (error) {
    if (isMissing(error)) {
      return
    }
    if (!isRefusal(error)) {
      const found = await readEntry(entry)
      if ("failure" in found && found.failure.reason === "deleted") {
        return
      }
    }
    throw error
  }
}
