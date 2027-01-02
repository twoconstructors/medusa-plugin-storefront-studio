import { useTranslation } from "react-i18next"
import { useSalesChannels } from "./api/sales-channels"
import { useWordList } from "./texts/use-edited-at"

/** "Web store and Wholesale". `null` is for all of them. */
export const useChannelNames = (ids: string[] | null): string => {
  const { t } = useTranslation()
  const listOf = useWordList()
  const { data: channels } = useSalesChannels({ enabled: ids !== null })
  return ids === null
    ? t("storefrontStudio.editor.publish.summary.allChannels")
    : channels
      ? listOf(
          ids.map(
            (id) =>
              channels.find((channel) => channel.id === id)?.name ??
              t("storefrontStudio.channels.deleted")
          )
        )
      : t("storefrontStudio.channels.number", { count: ids.length })
}
