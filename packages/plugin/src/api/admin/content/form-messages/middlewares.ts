import {
  authorize,
  validateAndTransformQuery,
  type MiddlewareRoute,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { AdminListFormMessages } from "./validators"

/**
 * Asks for a role's permission on customers, because a message is the same kind of
 * data. Lets every admin through in a store without Medusa's roles.
 */
const mayDo = (operation: "read" | "delete") =>
  authorize({ resource: "customer", operation: PolicyOperation[operation] })

export const adminFormMessagesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/content/form-messages",
    middlewares: [
      mayDo("read"),
      validateAndTransformQuery(AdminListFormMessages, {}),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/content/form-messages/:id",
    middlewares: [mayDo("read")],
  },
  {
    method: ["DELETE"],
    matcher: "/admin/content/form-messages/:id",
    middlewares: [mayDo("delete")],
  },
]
