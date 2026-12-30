import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { loadPermissions } from "../../../utils/may-read"
import { AdminDescribeLinks } from "./validators"

export const adminLinksMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/links",
    middlewares: [
      loadPermissions,
      validateAndTransformQuery(AdminDescribeLinks, {}),
    ],
  },
]
