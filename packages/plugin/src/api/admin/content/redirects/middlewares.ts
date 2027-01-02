import {
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { AdminBatchDelete, batchBodyParser } from "../../../utils/batch-delete"
import { loadPermissions } from "../../../utils/may-read"
import { uploadReader } from "../../../utils/read-upload"
import {
  AdminCheckAddress,
  AdminCreateRedirect,
  AdminListRedirects,
  AdminUpdateRedirect,
} from "./validators"

const MAX_FILE_SIZE = 5 * 1024 * 1024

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
    matcher: "/admin/content/redirects/imports",
    middlewares: [
      uploadReader({
        maxSize: MAX_FILE_SIZE,
        tooLarge: {
          code: "redirect_file_too_large",
          message: "A file with redirects can be up to 5 MB.",
        },
        what: "CSV file",
      }),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects/batch",
    bodyParser: batchBodyParser,
    middlewares: [validateAndTransformBody(AdminBatchDelete)],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects/:id",
    middlewares: [loadPermissions, validateAndTransformBody(AdminUpdateRedirect)],
  },
]
