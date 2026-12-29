import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { AdminDescribeLinks } from "./validators"

export const adminLinksMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/links",
    middlewares: [validateAndTransformQuery(AdminDescribeLinks, {})],
  },
]
