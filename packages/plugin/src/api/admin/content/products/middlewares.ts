import {
  authorize,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { AdminListProducts } from "./validators"

export const adminProductsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/products",
    middlewares: [
      // As Medusa's own list of products asks.
      authorize({ resource: "product", operation: PolicyOperation.read }),
      validateAndTransformQuery(AdminListProducts, {}),
    ],
  },
]
