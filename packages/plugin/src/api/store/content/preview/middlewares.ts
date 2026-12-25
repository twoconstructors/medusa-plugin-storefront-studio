import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { noStore } from "../../../utils/no-store"
import { StoreGetPreview } from "./validators"

export const storePreviewMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/store/content/preview/:id",
    middlewares: [noStore, validateAndTransformQuery(StoreGetPreview, {})],
  },
]
