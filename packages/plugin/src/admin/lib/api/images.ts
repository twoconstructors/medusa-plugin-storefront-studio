import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react"
import { useTranslation } from "react-i18next"
import type { ImageType } from "../../../images/formats"
import {
  changesOf,
  hasChanges,
  type ImageTexts,
  type TypedTexts,
} from "../draft/image-form"
import { imageKeys, touched, userKeys } from "./query-keys"
import {
  inTime,
  isGone,
  LISTED,
  NAMED,
  OPENED,
  readFrom,
  SETTLED,
  useLastError,
  useRefresh,
} from "./request"
import { deleteWithDetails, postFile, postWithDetails, sdk } from "./sdk"
import { toUploadFailure, UploadQueue, type SendFile } from "./upload-queue"
import { isMissing, isRefusal } from "./errors"
import { asShown } from "../texts/use-page-title"

/** The parts of a listed image that the screens use. */
export type ListedImage = {
  id: string
  url: string
  name: string
  type: ImageType
  /** In the original language, and `""` without one. */
  alt: string
  /** The entries that use it, in the draft or live. */
  usage_count: number
}

export type ImageList = { images: ListedImage[]; count: number }

const IMAGES = "/admin/content/images"

export const useImages = (query: { offset: number; limit: number }) =>
  useQuery({
    ...LISTED,
    queryKey: imageKeys.list(query),
    queryFn: () => readFrom<ImageList>(IMAGES, query),
  })

/** An entry that names an image, with the title of its draft. */
export type ImageEntry = {
  id: string
  type: string
  title: string
  /** They say whose site settings it is. */
  placements: { sales_channel_id: string | null }[]
}

/** An image that is read alone. */
export type OpenedImage = ListedImage &
  ImageTexts & {
    /** In bytes. */
    size: number
    /** In pixels. `null`, both of them, for an SVG that does not state them. */
    width: number | null
    height: number | null
    created_at: string
    /** `null` when no user uploaded it, or one who no longer exists. */
    created_by: { id: string; name: string } | null
    /** An image that has some of these cannot be deleted. */
    used_in: ImageEntry[]
    /** Those of which only earlier versions name it, and how many of them. */
    earlier_versions: (ImageEntry & { count: number })[]
  }

const pathOf = (id: string) => `${IMAGES}/${encodeURIComponent(id)}`

const readImage = async (id: string): Promise<OpenedImage> => {
  const { image } = await readFrom<{ image: OpenedImage }>(pathOf(id))
  return image
}

const imageQuery = (id: string) =>
  queryOptions({
    // Whoever types over what it was the last time could overwrite the rest.
    ...OPENED,
    queryKey: imageKeys.detail(id),
    queryFn: () => readImage(id),
  })

export const useOpenedImage = (id: string) => useQuery(imageQuery(id))

/** An image that a field of a form has, or none for `""`. */
export function useNamedImage(id: string) {
  const query = useQuery({
    ...imageQuery(id),
    staleTime: NAMED.staleTime,
    enabled: id !== "",
  })
  const { data, isFetching, refetch } = query
  return {
    data,
    /** Why it could not be loaded, also while that is tried again. */
    error: useLastError(query, id),
    isFetching,
    refetch,
  }
}

/** What to call images away from their fields, by their ids. */
export function useImageNames(ids: string[]) {
  const { t } = useTranslation()
  const known = [...new Set(ids)].filter((id) => id !== "")
  const images = useQueries({
    queries: known.map((id) => ({
      ...imageQuery(id),
      staleTime: NAMED.staleTime,
    })),
  })
  const find = (id: string) => images[known.indexOf(id)]
  const isGone = (id: string) => isMissing(find(id)?.error)
  /** `undefined` while it is not known, or when the image does not exist. */
  const nameOf = (id: string) => {
    const name = isGone(id) ? undefined : find(id)?.data?.name
    return name === undefined ? undefined : asShown(name)
  }
  return {
    isGone,
    isLoading: (id: string) => find(id)?.isPending ?? false,
    /** `undefined` when there is no picture to show. */
    urlOf: (id: string) => (isGone(id) ? undefined : find(id)?.data?.url),
    nameOf,
    /** The same for a place that always needs a text. */
    textOf: (id: string): string =>
      nameOf(id) ??
      (isGone(id)
        ? t("storefrontStudio.editor.image.missing")
        : find(id)?.isError
          ? t("storefrontStudio.editor.image.failed")
          : // It is there in a moment.
            "…"),
  }
}

/**
 * Saves what was changed of an image, which is live at once. When the answer is
 * lost, the server may have it all the same, so that is looked up before anyone
 * is told that it failed, or sends it again. `isUnknown` when the lookup failed
 * too. `image` can then be out of date, so the next save looks again first.
 */
export function useSaveImage(image: Pick<ListedImage, "id"> & ImageTexts) {
  const { id } = image
  const client = useQueryClient()
  const refreshLists = useRefresh(touched.imageTexts)
  /** The id, because a form can go on to another image. */
  const [unknown, setUnknown] = useState<string>()
  const isUnknown = unknown === id
  const lookUp = async () => {
    const stored = await readImage(id)
    client.setQueryData(imageKeys.detail(id), stored)
    setUnknown(undefined)
    return stored
  }

  const mutation = useMutation({
    mutationFn: async ({
      typed,
      locale,
    }: {
      typed: TypedTexts
      /** Missing for the original. */
      locale: string | undefined
    }) => {
      const known = isUnknown ? await lookUp() : image
      const changes = changesOf(known, typed, locale)
      if (isUnknown && hasChanges(known, changes)) {
        return
      }
      const wasOffline = !navigator.onLine
      try {
        await postWithDetails(pathOf(id), changes)
      } catch (error) {
        // Without a connection, nothing was sent.
        if (isRefusal(error) || wasOffline) {
          throw error
        }
        setUnknown(id)
        if (!hasChanges(await lookUp(), changes)) {
          throw error
        }
      }
    },
    // Also after an error, such as of one that is deleted.
    onSettled: () => void refreshLists(),
    networkMode: "always",
  })
  return {
    ...mutation,
    isUnknown,
    /** Shows what is stored, as soon as the server answers. */
    refresh: () => void client.invalidateQueries({ queryKey: imageKeys.detail(id) }),
  }
}

const deleteImage = ({ id }: Pick<ListedImage, "id">) =>
  deleteWithDetails(pathOf(id))

/**
 * Deletes an image for good, unless someone has started to use it. One that is
 * gone already, or whose answer was lost, counts as deleted too.
 */
export async function deleteUnusedImage(
  id: string
): Promise<"deleted" | "in_use"> {
  try {
    await deleteImage({ id })
    return "deleted"
  } catch (error) {
    if (isRefusal(error) && error.code === "image_in_use") {
      return "in_use"
    }
    if (isMissing(error)) {
      return "deleted"
    }
    if (!isRefusal(error) && (await isGone(() => readImage(id)))) {
      return "deleted"
    }
    throw error
  }
}

const readUser = async (): Promise<string> => {
  const { user } = await inTime(sdk.admin.user.me({ fields: "id" }))
  return user.id
}

/** Who is signed in, to say "you" instead of a name. */
export const useUserId = () =>
  useQuery({
    ...SETTLED,
    queryKey: userKeys.all,
    queryFn: readUser,
  })

const sendImage: SendFile<ListedImage> = async (file, options) => {
  const wasOffline = !navigator.onLine
  let sent: number | undefined
  try {
    return await postFile<{ image: ListedImage }>(IMAGES, file, {
      ...options,
      onProgress: (now) => {
        sent = now
        options.onProgress(now)
      },
    })
  } catch (error) {
    // Without any progress, a small file can have arrived all the same.
    const isCutOff = wasOffline || (sent !== undefined && sent < 1)
    return { failure: toUploadFailure(error, isCutOff) }
  }
}

export type ImageUploads = UploadQueue<ListedImage>

/**
 * What the signed-in user has in the queue. Loads the lists of images again when
 * one is stored.
 */
export function useImageUploads(queue: ImageUploads) {
  const { uploads, changes } = useSyncExternalStore(
    queue.subscribe,
    queue.getState
  )
  // Before the browser shows anything of someone who has signed out.
  useLayoutEffect(() => queue.hide(), [queue])
  useEffect(() => {
    // Without an answer, they stay hidden until the next one.
    const check = () => void queue.checkUser().catch(() => {})
    check()
    // Someone else can have signed in in another tab.
    window.addEventListener("focus", check)
    window.addEventListener("online", check)
    return () => {
      window.removeEventListener("focus", check)
      window.removeEventListener("online", check)
    }
  }, [queue])
  const client = useQueryClient()
  useEffect(() => {
    if (changes > 0) {
      void client.invalidateQueries({ queryKey: imageKeys.lists() })
    }
  }, [client, changes])
  return uploads
}

/**
 * Those of the Media page and of the editor. They go on while another screen of
 * the admin is open, and the Media page shows them again. Only closing the tab
 * ends them, or another user who signs in.
 */
export const mediaUploads: ImageUploads = new UploadQueue({
  send: sendImage,
  remove: deleteImage,
  readUser,
})

window.addEventListener("beforeunload", (event) => {
  if (mediaUploads.isBusy()) {
    event.preventDefault()
  }
})
