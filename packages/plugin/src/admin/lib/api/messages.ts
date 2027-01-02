import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { deleteBatch, findIds } from "./batch"
import type { useSalesChannels } from "./sales-channels"
import { isForbidden } from "./errors"
import { messageKeys } from "./query-keys"
import { deleteForSure, LISTED, OPENED, readFrom } from "./request"
import { deleteWithDetails } from "./sdk"

/** What a visitor sent through a contact form. */
export type Message = {
  id: string
  name: string
  email: string
  /** Can have line breaks. */
  message: string
  /** Of the page or the product, when the message was sent. */
  entry_title: string
  /** `null` for the original. */
  locale: string | null
  /** `null` when it is not known. */
  sales_channel_id: string | null
  created_at: string
}

const MESSAGES = "/admin/content/form-messages"

const pathOf = (id: string) => `${MESSAGES}/${encodeURIComponent(id)}`

export const useMessages = (
  query: { offset: number; limit: number },
  { enabled }: { enabled: boolean }
) =>
  useQuery({
    ...LISTED,
    queryKey: messageKeys.list(query),
    queryFn: () =>
      readFrom<{
        form_messages: Message[]
        count: number
        /** After how many days a message is deleted. `null` for never. */
        keep_days: number | null
      }>(MESSAGES, query),
    enabled,
  })

const readMessage = async (id: string): Promise<Message> => {
  const { form_message } = await readFrom<{ form_message: Message }>(pathOf(id))
  return form_message
}

export const useMessage = (id: string) =>
  useQuery({
    ...OPENED,
    queryKey: messageKeys.detail(id),
    queryFn: () => readMessage(id),
  })

export const deleteMessage = (id: string): Promise<void> =>
  deleteForSure(
    () => deleteWithDetails(pathOf(id)),
    () => readMessage(id)
  )

/** The ids of all that a list with this query finds, on any page. */
export const findMessageIds = (query: object): Promise<string[]> =>
  findIds(MESSAGES, "form_messages", query)

/** Deletes them for good, all or none. */
export const deleteMessages = (ids: string[]): Promise<void> =>
  deleteBatch(MESSAGES, ids, readMessage)

/** Opens the admin's own mail program. An address can have a `?` or a `&`. */
export const replyLink = (email: string): string =>
  `mailto:${email.split("@").map(encodeURIComponent).join("@")}`

/** In our own words: the server's are for a developer. `undefined` for the rest. */
export const useForbidden = (key = "storefrontStudio.messages.forbidden") => {
  const { t } = useTranslation()
  return (error: unknown): string | undefined =>
    isForbidden(error) ? t(key) : undefined
}

/** What to call the sales channel of a message. */
export const useChannelOf = ({
  data: channels,
}: Pick<ReturnType<typeof useSalesChannels>, "data">) => {
  const { t } = useTranslation()
  return ({ sales_channel_id }: Message): string => {
    if (sales_channel_id === null) {
      return t("storefrontStudio.messages.unknownChannel")
    }
    if (!channels) {
      return t("storefrontStudio.messages.channelNotLoaded")
    }
    return (
      channels.find(({ id }) => id === sales_channel_id)?.name ??
      t("storefrontStudio.channels.deleted")
    )
  }
}
