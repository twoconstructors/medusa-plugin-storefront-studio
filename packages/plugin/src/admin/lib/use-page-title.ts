import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { useDefinitionTexts } from "./definitions"
import type { ImageEntry } from "./images"
import { isChannelGone, useSalesChannels } from "./sales-channels"
import { settingsChannelOf } from "./sections"

/** A text as the browser shows it, which is also how someone can type it. */
export const asShown = (text: string) =>
  text.normalize("NFC").replace(/\s+/g, " ").trim()

/**
 * What to call each of the entries that name an image: by its title, or by its type
 * when that gives it none. The site settings of one sales channel say whose they are,
 * such as "Site settings for Pop-up shop". `kind` is the type to show beside a title,
 * and missing where the name has it already.
 */
export const useEntryNames = (
  entries: ImageEntry[],
  types: DefinitionDescription[] | undefined
): { name: string; kind: string | undefined }[] => {
  const pageTitle = usePageTitle()
  const { labelOf } = useDefinitionTexts("content_types")
  const channelName = useChannelName(entries)

  return entries.map((entry) => {
    const definition = types?.find(({ type }) => type === entry.type)
    const kind = definition && labelOf(definition)
    if (asShown(entry.title) !== "" || definition?.is_addressed !== false) {
      return { name: pageTitle(entry.title), kind }
    }
    const channelId = settingsChannelOf(entry)
    return {
      name:
        channelId === null
          ? labelOf(definition)
          : channelName(labelOf(definition), channelId),
      kind: undefined,
    }
  })
}

/** The names are only loaded when one of the entries needs them. */
const useChannelName = (entries: ImageEntry[]) => {
  const { t } = useTranslation()
  const channels = useSalesChannels({
    enabled: entries.some((entry) => settingsChannelOf(entry) !== null),
  })
  return (type: string, channelId: string): string => {
    const name = channels.data?.find(({ id }) => id === channelId)?.name
    if (name !== undefined) {
      return t("storefrontStudio.settings.nameFor", { type, name })
    }
    return channels.isFetching
      ? // It is there in a moment, also one that was just made.
        t("storefrontStudio.settings.nameFor", { type, name: "…" })
      : t("storefrontStudio.settings.nameFor", {
          type,
          context: isChannelGone(channels, channelId) ? "deleted" : "unknown",
        })
  }
}

/** What to call a page: by its title, or "Untitled". */
export const usePageTitle = () => {
  const { t } = useTranslation()
  return (title: string): string =>
    asShown(title) || t("storefrontStudio.pages.untitled")
}
