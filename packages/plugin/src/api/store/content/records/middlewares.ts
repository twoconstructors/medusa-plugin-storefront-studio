import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreGetRecordEntry } from "./validators"

export const storeRecordsMiddlewares: MiddlewareRoute[] = [
  "/store/content/products/:id",
  "/store/content/collections/:id",
  "/store/content/categories/:id",
].map((matcher) => ({
  method: ["GET"],
  matcher,
  middlewares: [validateAndTransformQuery(StoreGetRecordEntry, {})],
}))
