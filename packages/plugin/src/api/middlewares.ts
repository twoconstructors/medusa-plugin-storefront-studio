import { defineMiddlewares } from "@medusajs/framework/http"
import { adminEntriesMiddlewares } from "./admin/content/entries/middlewares"
import { adminPlacementsMiddlewares } from "./admin/content/placements/middlewares"
import { storeEntriesMiddlewares } from "./store/content/entries/middlewares"
import { storeHomeMiddlewares } from "./store/content/home/middlewares"
import { storePreviewMiddlewares } from "./store/content/preview/middlewares"

export default defineMiddlewares({
  routes: [
    ...adminEntriesMiddlewares,
    ...adminPlacementsMiddlewares,
    ...storeEntriesMiddlewares,
    ...storeHomeMiddlewares,
    ...storePreviewMiddlewares,
  ],
})
