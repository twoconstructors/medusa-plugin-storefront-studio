import {
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { AdminBatchDelete, batchBodyParser } from "../../../utils/batch-delete"
import { mayDoContent } from "../../../utils/may-do"
import { uploadReader } from "../../../utils/read-upload"
import {
  AdminCheckAddress,
  AdminCreateRedirect,
  AdminListRedirects,
  AdminUpdateRedirect,
} from "./validators"

const MAX_FILE_SIZE = 5 * 1024 * 1024

export const adminRedirectsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/redirects",
    middlewares: [
      mayDoContent("read"),
      validateAndTransformQuery(AdminListRedirects, {}),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/redirects/address",
    middlewares: [
      mayDoContent("read"),
      validateAndTransformQuery(AdminCheckAddress, {}),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects",
    middlewares: [
      mayDoContent("create"),
      validateAndTransformBody(AdminCreateRedirect),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/redirects/:id",
    middlewares: [mayDoContent("read")],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects/imports",
    // Before the file is read, so that nobody else can fill the memory.
    middlewares: [
      // An import also changes redirects that are there.
      mayDoContent("create", "update"),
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
    middlewares: [
      mayDoContent("delete"),
      validateAndTransformBody(AdminBatchDelete),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects/:id",
    middlewares: [
      mayDoContent("update"),
      validateAndTransformBody(AdminUpdateRedirect),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/redirects/imports/:transaction_id/confirm",
    middlewares: [mayDoContent("create", "update")],
  },
  {
    method: ["DELETE"],
    matcher: "/admin/content/redirects/:id",
    middlewares: [mayDoContent("delete")],
  },
]
