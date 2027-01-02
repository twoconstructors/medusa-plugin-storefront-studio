import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import {
  ENTRIES,
  QUERY_KEY,
  useDefinitions,
  type Entry,
  type EntryList,
  type ListedEntry,
} from "./entries"
import { useSalesChannels } from "./sales-channels"
import { postWithDetails, sdk } from "./sdk"
import { MENUS_PATH, settingsChannelOf } from "../sections"
import { isRefusal } from "../texts/use-error-text"
import { asShown } from "../texts/use-page-title"

export const MENU = "menu"

/** The list that a menu consists of. */
export const ITEMS = "items"

export const menuPath = (id: string) => `${MENUS_PATH}/${id}`

/** What a menu's placement has before the place, such as in `menu:header`. */
const ROLE_START = "menu:"

/** What the content API calls the use of a menu in a place. */
export const placementRole = (place: string) => ROLE_START + place

/** The place of a menu, such as `header`, by its placement. */
export const placeOf = ({
  placements,
}: Pick<ListedEntry, "placements">): string =>
  placements
    .find(({ role }) => role.startsWith(ROLE_START))
    ?.role.slice(ROLE_START.length) ?? ""

/** A menu, as far as it matters to the others. */
export type KnownMenu = {
  /** Of the entry. */
  id: string
  title: string
  place: string
  /** `null` for all channels without a menu of their own in the place. */
  channelId: string | null
  isLive: boolean
}

export const toKnown = (
  entry: Pick<ListedEntry, "id" | "status" | "placements"> & {
    draft: Pick<ListedEntry["draft"], "title">
  }
): KnownMenu => ({
  id: entry.id,
  title: entry.draft.title,
  place: placeOf(entry),
  channelId: settingsChannelOf(entry),
  isLive: entry.status !== "draft",
})

/** The most entries that one request gives. */
const LIMIT = 100
/** How long a request may take, in milliseconds. */
const REQUEST_TIMEOUT = 60_000

/** All menus that there are, also those that were never published, by name. */
export async function loadMenus(): Promise<KnownMenu[]> {
  const menus: KnownMenu[] = []
  for (;;) {
    const { entries, count } = await sdk.client.fetch<EntryList>(ENTRIES, {
      query: { type: MENU, order: "title", offset: menus.length, limit: LIMIT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    })
    menus.push(...entries.map(toKnown))
    if (entries.length === 0 || menus.length >= count) {
      return menus
    }
  }
}

/** The menu of a place that a channel has of its own, or the default one for `null`. */
export const menuAt = (
  menus: KnownMenu[],
  place: string,
  channelId: string | null
): KnownMenu | undefined =>
  menus.find((menu) => menu.place === place && menu.channelId === channelId)

/** What to call a menu: by its title, or "Untitled menu". */
export const useMenuTitle = () => {
  const { t } = useTranslation()
  return (title: string): string =>
    asShown(title) || t("storefrontStudio.menus.untitled")
}

const MENUS_KEY = [QUERY_KEY, "menus"]

/** Tells the list of menus how one of them is now, as its editor has it. */
export function useKnownAs(
  menu: KnownMenu | undefined,
  /** The list, which can be loaded again while a change is not saved yet. */
  known: KnownMenu[] | undefined
): void {
  const client = useQueryClient()
  const inList = known?.find(({ id }) => id === menu?.id)
  const isDifferent =
    inList !== undefined &&
    (inList.title !== menu?.title || inList.isLive !== menu.isLive)
  useEffect(() => {
    if (menu && isDifferent) {
      client.setQueryData<KnownMenu[]>(MENUS_KEY, (known) =>
        known?.map((one) => (one.id === menu.id ? menu : one))
      )
    }
  })
}

/** Which menus there are, and where they can be. */
export function useMenus() {
  const { t } = useTranslation()
  const menus = useQuery({
    queryKey: MENUS_KEY,
    queryFn: loadMenus,
    // Someone else can have added one.
    staleTime: 0,
    // Without a connection, an error now and not a wait until there is one.
    networkMode: "always",
  })
  const definitions = useDefinitions()
  const channels = useSalesChannels()
  const places = definitions.data?.menu_places

  return {
    /** Missing when they are not known, and so are the places. */
    menus: menus.data,
    places,
    channels,
    /** Why the channels' names are not known, as the key of a text. */
    channelsProblem: channels.data
      ? undefined
      : isRefusal(channels.error) && channels.error.status === 403
        ? "storefrontStudio.settings.sets.forbidden"
        : channels.isError
          ? "storefrontStudio.settings.sets.add.failed"
          : undefined,
    error: menus.error ?? definitions.error,
    isFetching: menus.isFetching || definitions.isFetching,
    refetch: () => Promise.all([menus.refetch(), definitions.refetch()]),
    /** What to call a place, also one that the options do not have any more. */
    placeName: (role: string): string =>
      places?.find((place) => place.role === role)?.name ?? role,
    /** Who uses a menu, by the channel that has it. */
    userName: (channelId: string | null): string =>
      channelId === null
        ? t("storefrontStudio.menus.usedBy.default")
        : (channels.data?.find(({ id }) => id === channelId)?.name ??
          (channels.isPending
            ? "…"
            : t(
                `storefrontStudio.menus.usedBy.${channels.data ? "deleted" : "unknown"}`
              ))),
  }
}

export type Menus = ReturnType<typeof useMenus>

/** Gives back the one that is there, if there is one, so it can be repeated. */
export async function createMenu(menu: {
  title: string
  place: string
  channelId: string | null
  /** The id of the one to copy, or `""` for an empty one. */
  copyFrom: string
}): Promise<{ id: string; title: string; wasThere: boolean }> {
  const { title, place, channelId, copyFrom } = menu
  // Someone else can have made it, or an earlier attempt without an answer.
  const there = menuAt(await loadMenus(), place, channelId)
  if (there) {
    return { id: there.id, title: there.title, wasThere: true }
  }
  const { entry } = await postWithDetails<{ entry: Entry }>(
    ENTRIES,
    {
      type: MENU,
      title,
      role: place,
      sales_channel_id: channelId,
      ...(copyFrom !== "" && { copy_from: copyFrom }),
    },
    AbortSignal.timeout(REQUEST_TIMEOUT)
  )
  return {
    id: entry.id,
    title: entry.draft.title,
    // Someone else can have made it since, and then the answer is theirs.
    wasThere: entry.draft.title !== title,
  }
}
