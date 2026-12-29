import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreGetSettings } from "./validators"

export const storeSettingsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/store/content/settings",
    middlewares: [validateAndTransformQuery(StoreGetSettings, {})],
  },
]
