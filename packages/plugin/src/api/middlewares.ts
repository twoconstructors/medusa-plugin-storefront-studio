import { defineMiddlewares } from "@medusajs/framework/http"
import { adminEntriesMiddlewares } from "./admin/content/entries/middlewares"

export default defineMiddlewares({
  routes: [...adminEntriesMiddlewares],
})
