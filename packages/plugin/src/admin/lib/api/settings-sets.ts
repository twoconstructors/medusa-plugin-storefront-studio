import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import {
  ENTRIES,
  SETTINGS,
  type Entry,
  type EntryList,
} from "./entries"
import {
  isChannelGone,
  useSalesChannels,
  type SalesChannel,
} from "./sales-channels"
import { entryKeys } from "./query-keys"
import { CURRENT, MOST_AT_ONCE, readAll, readFrom } from "./request"
import { postWithDetails } from "./sdk"
import { settingsChannelOf } from "../sections"
import { isForbidden } from "./errors"

/** The site settings of one sales channel, or the default. */
export type SettingsSet = {
  /** Of the entry. */
  id: string
  /** `null` for the default. */
  channelId: string | null
  isLive: boolean
}

/** All sets that there are, also those that were never published. */
export const loadSettingsSets = (): Promise<SettingsSet[]> =>
  readAll(async (offset) => {
    const { entries, count } = await readFrom<EntryList>(ENTRIES, {
      type: SETTINGS,
      offset,
      limit: MOST_AT_ONCE,
    })
    const rows = entries.map((entry) => ({
      id: entry.id,
      channelId: settingsChannelOf(entry),
      isLive: entry.status !== "draft",
    }))
    return { rows, count }
  })

/**
 * Which sales channels have settings of their own, and what to call them. The names
 * are Medusa's, which a role may not see and which can fail to load: the settings
 * are there all the same.
 */
export function useSettingsSets() {
  const { t } = useTranslation()
  const sets = useQuery({
    ...CURRENT,
    queryKey: entryKeys.list("all-settings"),
    queryFn: loadSettingsSets,
  })
  const channels = useSalesChannels()
  const cannotSee = isForbidden(channels.error)
  /** Why it is not known whose sets there are, if it is not. */
  const problem = !sets.data
    ? ("failed" as const)
    : channels.data
      ? undefined
      : cannotSee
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
    isReady: sets.isFetched && channels.isFetched,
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
    { type: SETTINGS, sales_channel_id: channelId, copy_default: isCopy }
  )
  return entry.id
}
