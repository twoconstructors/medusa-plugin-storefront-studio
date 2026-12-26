import {
  authorize,
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { readUpload } from "./read-upload"
import { AdminListImages, AdminSaveImage } from "./validators"

/**
 * Asks for a role's permission on files, like Medusa's own uploads. Lets every
 * admin through in a store without Medusa's roles and permissions.
 */
const mayDo = (operation: "read" | "create" | "update" | "delete") =>
  authorize({ resource: "file", operation: PolicyOperation[operation] })

export const adminImagesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/images",
    middlewares: [
      mayDo("read"),
      validateAndTransformQuery(AdminListImages, {}),
    ],
  },
  {
    // The login and the permission are checked before the file is read, so that
    // nobody else can fill the memory.
    method: ["POST"],
    matcher: "/admin/content/images",
    middlewares: [mayDo("create"), readUpload],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/images/:id",
    middlewares: [mayDo("read")],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/images/:id",
    middlewares: [mayDo("update"), validateAndTransformBody(AdminSaveImage)],
  },
  {
    method: ["DELETE"],
    matcher: "/admin/content/images/:id",
    middlewares: [mayDo("delete")],
  },
]
