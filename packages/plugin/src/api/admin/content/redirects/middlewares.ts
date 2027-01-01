import {
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import {
  AdminCreateRedirect,
  AdminListRedirects,
  AdminUpdateRedirect,
} from "./validators"

export const adminRedirectsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/redirects",
    middlewares: [validateAndTransformQuery(AdminListRedirects, {})],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects",
    middlewares: [validateAndTransformBody(AdminCreateRedirect)],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects/:id",
    middlewares: [validateAndTransformBody(AdminUpdateRedirect)],
  },
]
