import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreGetMenu } from "./validators"

export const storeMenusMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/store/content/menus/:role",
    middlewares: [validateAndTransformQuery(StoreGetMenu, {})],
  },
]
