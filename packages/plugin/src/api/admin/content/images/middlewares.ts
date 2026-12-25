import {
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { readUpload } from "./read-upload"
import { AdminListImages, AdminSaveImage } from "./validators"

export const adminImagesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/images",
    middlewares: [validateAndTransformQuery(AdminListImages, {})],
  },
  {
    // Runs after the login was checked, so that nobody else can fill the memory.
    method: ["POST"],
    matcher: "/admin/content/images",
    middlewares: [readUpload],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/images/:id",
    middlewares: [validateAndTransformBody(AdminSaveImage)],
  },
]
