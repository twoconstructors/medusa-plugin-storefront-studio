import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreGetHome } from "./validators"

export const storeHomeMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/store/content/home",
    middlewares: [validateAndTransformQuery(StoreGetHome, {})],
  },
]
