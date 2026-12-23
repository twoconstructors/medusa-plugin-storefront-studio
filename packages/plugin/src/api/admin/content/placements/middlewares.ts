import {
  validateAndTransformBody,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { AdminListPlacements, AdminSetPlacement } from "./validators"

export const adminPlacementsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/placements",
    middlewares: [validateAndTransformQuery(AdminListPlacements, {})],
  },
  {
    method: ["POST"],
    matcher: "/admin/content/placements",
    middlewares: [validateAndTransformBody(AdminSetPlacement)],
  },
]
