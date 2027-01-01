import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreFindRedirect, StoreGetRedirect } from "./validators"

export const storeRedirectsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/store/content/redirects",
    middlewares: [validateAndTransformQuery(StoreFindRedirect, {})],
  },
  {
    method: ["GET"],
    matcher: "/store/content/redirects/:type/:slug",
    middlewares: [validateAndTransformQuery(StoreGetRedirect, {})],
  },
]
