import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import { storefrontStudioCreateRedirectsWorkflow } from "../../../../workflows/create-redirects"
import { sendOwnErrors } from "../../../utils/own-errors"
import { withHiddenBy } from "./hidden-by"
import type { AdminCreateRedirect, AdminListRedirects } from "./validators"

export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListRedirects>,
  res: MedusaResponse
): Promise<void> {
  const { order, offset, limit, ...filters } =
    req.validatedQuery as AdminListRedirects
  const { redirects, count } = await req.scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .listRedirects(filters, { order, offset, limit })
  res.json({
    redirects: await withHiddenBy(req, redirects),
    count,
    offset,
    limit,
  })
}

export async function POST(
  req: AuthenticatedMedusaRequest<AdminCreateRedirect>,
  res: MedusaResponse
): Promise<void> {
  await sendOwnErrors(req, res, async () => {
    const { result } = await storefrontStudioCreateRedirectsWorkflow(
      req.scope
    ).run({ input: { redirects: [req.validatedBody] } })
    const [redirect] = await withHiddenBy(req, result.redirects)
    res.json({ redirect })
  })
}
