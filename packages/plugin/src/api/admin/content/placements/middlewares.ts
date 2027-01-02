import {
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { mayDoContent } from "../../../utils/may-do"
import { AdminListPlacements, AdminSetPlacement } from "./validators"

export const adminPlacementsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/placements",
    middlewares: [
      mayDoContent("read"),
      validateAndTransformQuery(AdminListPlacements, {}),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/placements",
    middlewares: [
      mayDoContent("update"),
      validateAndTransformBody(AdminSetPlacement),
    ],
  },
  {
    // No content is deleted: the channel gets the default one.
    method: ["DELETE"],
    matcher: "/admin/content/placements/:id",
    middlewares: [mayDoContent("update")],
  },
]
