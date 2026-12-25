import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useEffect, useSyncExternalStore } from "react"
import type { ImageType } from "../../images/formats"
import { QUERY_KEY } from "./entries"
import { postFile, sdk } from "./sdk"
import { toUploadFailure, UploadQueue, type SendFile } from "./upload-queue"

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

/** While another page or other filters load, `data` is the list before them. */
export const useImages = (query: { offset: number; limit: number }) =>
  useQuery({
    queryKey: [QUERY_KEY, "images", query],
    queryFn: () => sdk.client.fetch<ImageList>(IMAGES, { query }),
    placeholderData: keepPreviousData,
    // Saving a page changes where its images are used.
    staleTime: 0,
  })

/** How long deleting an image may take, in milliseconds. */
const DELETE_TIMEOUT = 60_000

const deleteImage = ({ id }: Pick<ListedImage, "id">) =>
  sdk.client.fetch(`${IMAGES}/${encodeURIComponent(id)}`, {
    method: "DELETE",
    signal: AbortSignal.timeout(DELETE_TIMEOUT),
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

export const createImageUploads = (): ImageUploads =>
  new UploadQueue({ send: sendImage, remove: deleteImage })

/** What is in the queue. Loads the lists of images again when one is stored. */
export function useImageUploads(queue: ImageUploads) {
  const { uploads, changes } = useSyncExternalStore(
    queue.subscribe,
    queue.getState
  )
  const client = useQueryClient()
  useEffect(() => {
    if (changes > 0) {
      void client.invalidateQueries({ queryKey: [QUERY_KEY, "images"] })
    }
  }, [changes])
  return uploads
}

/**
 * Those of the Media page. They go on while another screen of the admin is open,
 * and the page shows them again. Only closing the tab ends them.
 */
export const mediaUploads = createImageUploads()

window.addEventListener("beforeunload", (event) => {
  if (mediaUploads.isBusy()) {
    event.preventDefault()
  }
})
