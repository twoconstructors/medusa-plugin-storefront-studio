import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreListEntries } from "./validators"

export const storeEntriesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/store/content/entries/:type",
    middlewares: [validateAndTransformQuery(StoreListEntries, {})],
  },
]
