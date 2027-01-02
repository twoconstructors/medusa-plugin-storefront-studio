import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { storefrontStudioUploadImageWorkflow } from "../../../../workflows/upload-image"
import { userIdOf, withUploader, withUploaders } from "../../../utils/saved-by"
import { storeLanguages } from "../../../utils/store-languages"
import type { AdminListImages } from "./validators"

export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListImages>,
  res: MedusaResponse
): Promise<void> {
  const { order, offset, limit, ...filters } =
    req.validatedQuery as AdminListImages
  const [images, count] = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .listAndCountImages(filters, { order, skip: offset, take: limit })
  res.json({
    images: await withUploaders(req.scope, images),
    count,
    offset,
    limit,
  })
}

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { others } = await storeLanguages(req.scope)
  // `readUpload` has refused a request without a file.
  const { originalname, buffer } = req.file!
  const { result } = await storefrontStudioUploadImageWorkflow(req.scope).run({
    input: {
      name: originalname,
      content: buffer.toString("base64"),
      user_id: userIdOf(req),
    },
  })
  const image = await withUploader(req.scope, result.image)
  res.json({
    image: {
      ...image,
      // In the form of an image that is read. A new one has none yet.
      translations: Object.fromEntries(others.map((locale) => [locale, ""])),
    },
  })
}
