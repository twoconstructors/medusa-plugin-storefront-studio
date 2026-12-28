import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreGetProductEntry } from "./validators"

export const storeProductsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/store/content/products/:id",
    middlewares: [validateAndTransformQuery(StoreGetProductEntry, {})],
  },
]
