import { defineMiddlewares } from "@medusajs/framework/http"
import { adminEntriesMiddlewares } from "./admin/content/entries/middlewares"
import { storeEntriesMiddlewares } from "./store/content/entries/middlewares"

export default defineMiddlewares({
  routes: [...adminEntriesMiddlewares, ...storeEntriesMiddlewares],
})
