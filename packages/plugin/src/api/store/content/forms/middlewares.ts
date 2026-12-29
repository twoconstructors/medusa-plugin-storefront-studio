import {
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { StoreSubmitFormParams } from "./validators"

export const storeFormsMiddlewares: MiddlewareRoute[] = [
  {
    // The workflow checks the body, and names what is wrong in each field.
    method: ["POST"],
    matcher: "/store/content/forms/:entry_id/:block_id",
    middlewares: [validateAndTransformQuery(StoreSubmitFormParams, {})],
  },
]
