import type { MiddlewareRoute } from "@medusajs/framework/http"
import { mayDoContent } from "../../utils/may-do"

/** What every screen for content loads beside the content. */
export const adminContentMiddlewares: MiddlewareRoute[] = [
  "/admin/content/definitions",
  "/admin/content/languages",
  "/admin/content/storefronts",
  "/admin/content/version",
].map((matcher) => ({
  method: ["GET"],
  matcher,
  middlewares: [mayDoContent("read")],
}))
