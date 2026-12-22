import {
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { AdminCreateEntry, AdminListEntries, AdminSaveDraft } from "./validators"

/**
 * A save sends the whole draft. Medusa's own limit is 100 KB. Medusa reads the
 * body before it checks the login, so this limit is open to anyone.
 */
const bodyParser = { sizeLimit: "5mb" }

export const adminEntriesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/entries",
    middlewares: [validateAndTransformQuery(AdminListEntries, {})],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries",
    bodyParser,
    middlewares: [validateAndTransformBody(AdminCreateEntry)],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/entries/:id",
    bodyParser,
    middlewares: [validateAndTransformBody(AdminSaveDraft)],
  },
]
