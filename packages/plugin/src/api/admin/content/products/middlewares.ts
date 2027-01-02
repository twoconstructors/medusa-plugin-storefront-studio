import {
  authorize,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { mayDoContent } from "../../../utils/may-do"
import { AdminListProducts } from "./validators"

export const adminProductsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/products",
    middlewares: [
      // As Medusa's own list of products asks.
      authorize({ resource: "product", operation: PolicyOperation.read }),
      // The list has the start of each description, also of a draft.
      mayDoContent("read"),
      validateAndTransformQuery(AdminListProducts, {}),
    ],
  },
]
