import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { storefrontStudioDeleteImageWorkflow } from "../../../../../workflows/delete-image"
import { storefrontStudioSaveImageWorkflow } from "../../../../../workflows/save-image"
import { imageTranslations } from "../../../../../workflows/steps/image-texts"
import { sendOwnErrors } from "../../../../utils/own-errors"
import { withEntryTitles } from "../../../../utils/product-titles"
import { withUploaders } from "../../../../utils/saved-by"
import { storeLanguages } from "../../../../utils/store-languages"
import type { AdminSaveImage } from "../validators"

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { id } = req.params
  const found = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .retrieveImage(id)
  const { others } = await storeLanguages(req.scope)
  const translations = await imageTranslations(req.scope, id, others)
  const [image] = await withUploaders(req.scope, [{ ...found, translations }])
  res.json({ image: await withEntryTitles(req, image) })
}

export async function POST(
  req: AuthenticatedMedusaRequest<AdminSaveImage>,
  res: MedusaResponse
): Promise<void> {
  const { result } = await storefrontStudioSaveImageWorkflow(req.scope).run({
    input: { ...req.validatedBody, id: req.params.id },
  })
  const [image] = await withUploaders(req.scope, [result.image])
  res.json({ image: await withEntryTitles(req, image) })
}

export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioDeleteImageWorkflow(
      req.scope
    ).run({ input: { id: req.params.id } })
    res.json({ id: result.id, object: "image", deleted: true })
  })
}
