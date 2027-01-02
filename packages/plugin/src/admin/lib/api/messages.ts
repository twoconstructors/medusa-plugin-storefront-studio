import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { deleteBatch, findIds } from "./batch"
import { QUERY_KEY } from "./entries"
import type { useSalesChannels } from "./sales-channels"
import { deleteWithDetails, sdk } from "./sdk"
import { isMissing, isRefusal } from "../texts/use-error-text"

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

/** How long a request may take, in milliseconds. */
const REQUEST_TIMEOUT = 60_000

const pathOf = (id: string) => `${MESSAGES}/${encodeURIComponent(id)}`

/** While another page or other filters load, `data` is the list before them. */
export const useMessages = (
  query: { offset: number; limit: number },
  { enabled }: { enabled: boolean }
) =>
  useQuery({
    queryKey: [QUERY_KEY, "messages", query],
    queryFn: () =>
      sdk.client.fetch<{
        form_messages: Message[]
        count: number
        /** After how many days a message is deleted. `null` for never. */
        keep_days: number | null
      }>(MESSAGES, { query }),
    placeholderData: keepPreviousData,
    enabled,
    // They arrive without anything that happens here.
    staleTime: 0,
  })

const readMessage = async (id: string): Promise<Message> => {
  const { form_message } = await sdk.client.fetch<{ form_message: Message }>(
    pathOf(id),
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT) }
  )
  return form_message
}

export const useMessage = (id: string) =>
  useQuery({
    queryKey: [QUERY_KEY, "message", id],
    queryFn: () => readMessage(id),
    staleTime: 0,
    gcTime: 0,
    retry: (count, error) => !isRefusal(error) && count < 1,
    // Without a connection, an error now and not a wait until there is one.
    networkMode: "always",
  })

/**
 * Deletes a message for good. One that is gone already, or whose answer was lost,
 * counts as deleted too.
 */
export async function deleteMessage(id: string): Promise<void> {
  try {
    await deleteWithDetails(pathOf(id), AbortSignal.timeout(REQUEST_TIMEOUT))
  } catch (error) {
    const isGone =
      isMissing(error) ||
      (!isRefusal(error) &&
        (await readMessage(id).then(() => false, isMissing)))
    if (!isGone) {
      throw error
    }
  }
}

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
    isRefusal(error) && error.status === 403
      ? t(key)
      : undefined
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
