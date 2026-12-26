/** The images that are accepted, with the extension of a stored file. */
export const imageExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
} as const

export type ImageType = keyof typeof imageExtensions

export const imageTypes = Object.keys(imageExtensions) as ImageType[]

const MAX_IMAGE_MB = 20

/** In bytes. A file of exactly this size is accepted. */
export const MAX_IMAGE_SIZE = MAX_IMAGE_MB * 1024 * 1024

export const IMAGE_TOO_LARGE = {
  code: "image_too_large",
  message: `An image can be up to ${MAX_IMAGE_MB} MB.`,
} as const
