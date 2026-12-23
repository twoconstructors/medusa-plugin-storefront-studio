import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreGetEntry, StoreListEntries } from "./validators"

export const storeEntriesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/store/content/entries/:type",
    middlewares: [validateAndTransformQuery(StoreListEntries, {})],
  },
  {
    method: ["GET"],
    matcher: "/store/content/entries/:type/:slug",
    middlewares: [validateAndTransformQuery(StoreGetEntry, {})],
  },
]
