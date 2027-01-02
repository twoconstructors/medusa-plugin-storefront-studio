import { authorize, type MiddlewareRoute } from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { mayDoContent } from "../../../utils/may-do"
import { RECORD_RESOURCES } from "../../../utils/may-read"

/** One collection or category with what describes it, as Medusa's own routes ask. */
export const adminRecordsMiddlewares: MiddlewareRoute[] = (
  [
    ["/admin/content/collections/:id", RECORD_RESOURCES.collection],
    ["/admin/content/categories/:id", RECORD_RESOURCES.category],
  ] as const
).map(([matcher, resource]) => ({
  method: ["GET"],
  matcher,
  middlewares: [
    authorize({ resource, operation: PolicyOperation.read }),
    mayDoContent("read"),
  ],
}))
