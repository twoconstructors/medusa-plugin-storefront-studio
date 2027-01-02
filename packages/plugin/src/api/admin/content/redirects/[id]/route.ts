import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../../modules/storefront-studio"
import { redirectNotFound } from "../../../../../modules/storefront-studio/domain/redirects"
import { storefrontStudioDeleteRedirectsWorkflow } from "../../../../../workflows/delete-redirects"
import { storefrontStudioUpdateRedirectsWorkflow } from "../../../../../workflows/update-redirects"
import { sendOwnErrors } from "../../../../utils/own-errors"
import { withHiddenBy } from "../hidden-by"
import type { AdminUpdateRedirect } from "../validators"

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { id } = req.params
  const redirect = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findRedirect(id)
  if (!redirect) {
    throw redirectNotFound(id)
  }
  const [described] = await withHiddenBy(req, [redirect])
  res.json({ redirect: described })
}

export async function POST(
  req: AuthenticatedMedusaRequest<AdminUpdateRedirect>,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioUpdateRedirectsWorkflow(
      req.scope
    ).run({
      input: { redirects: [{ ...req.validatedBody, id: req.params.id }] },
    })
    const [redirect] = await withHiddenBy(req, result.redirects)
    res.json({ redirect })
  })
}

export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { id } = req.params
  await storefrontStudioDeleteRedirectsWorkflow(req.scope).run({
    input: { ids: [id] },
  })
  res.json({ id, object: "redirect", deleted: true })
}
