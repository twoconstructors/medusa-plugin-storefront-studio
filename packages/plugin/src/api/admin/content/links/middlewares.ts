import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { mayDoContent } from "../../../utils/may-do"
import { AdminDescribeLinks } from "./validators"

export const adminLinksMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/links",
    middlewares: [
      mayDoContent("read"),
      validateAndTransformQuery(AdminDescribeLinks, {}),
    ],
  },
]
