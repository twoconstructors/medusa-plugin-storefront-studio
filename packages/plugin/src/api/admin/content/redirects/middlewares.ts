import {
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { loadPermissions } from "../../../utils/may-read"
import {
  AdminCheckAddress,
  AdminCreateRedirect,
  AdminListRedirects,
  AdminUpdateRedirect,
} from "./validators"

// What the answers tell of products and the like depends on the role.
export const adminRedirectsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/redirects",
    middlewares: [loadPermissions, validateAndTransformQuery(AdminListRedirects, {})],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/redirects/address",
    middlewares: [loadPermissions, validateAndTransformQuery(AdminCheckAddress, {})],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects",
    middlewares: [loadPermissions, validateAndTransformBody(AdminCreateRedirect)],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/redirects/:id",
    middlewares: [loadPermissions],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects/:id",
    middlewares: [loadPermissions, validateAndTransformBody(AdminUpdateRedirect)],
  },
]
