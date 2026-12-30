import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { describeLinks } from "../../../utils/described-links"
import type { AdminDescribeLinks } from "./validators"

/** What these links lead to, in the order in which they were asked for. */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminDescribeLinks>,
  res: MedusaResponse
): Promise<void> {
  const { link } = req.validatedQuery as AdminDescribeLinks
  res.json({ links: await describeLinks(req, link) })
}
