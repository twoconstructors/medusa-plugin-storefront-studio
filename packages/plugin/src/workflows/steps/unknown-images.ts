import type { MedusaContainer } from "@medusajs/framework/types"
import {
  imageReferences,
  type ContentError,
  type ImageReference,
  type StoredContent,
} from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"
import { inUsedLanguages } from "./locale-warnings"

const serviceOf = (container: MedusaContainer) =>
  container.resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

/** A warning at each field that names an image that does not exist. */
export async function unknownImages(
  container: MedusaContainer,
  type: string,
  content: StoredContent
): Promise<ContentError[]> {
  return (await findUnknown(container, type, content)).map(toError)
}

/** The ones that a publish refuses. */
export async function unknownImagesToPublish(
  container: MedusaContainer,
  type: string,
  content: StoredContent
): Promise<ContentError[]> {
  const unknown = await findUnknown(container, type, content)
  return (await inUsedLanguages(container, unknown)).map(toError)
}

async function findUnknown(
  container: MedusaContainer,
  type: string,
  content: StoredContent
): Promise<ImageReference[]> {
  const named = imageReferences(type, content)
  const ids = [...new Set(named.map(({ id }) => id))]
  const known = new Set(await serviceOf(container).findImageIds(ids))
  return named.filter(({ id }) => !known.has(id))
}

const toError = ({ path }: ImageReference): ContentError => ({
  path,
  code: "unknown_image",
  message: "This image does not exist any more. Choose another one.",
})
