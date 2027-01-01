import { defineMiddlewares } from "@medusajs/framework/http"
import { adminEntriesMiddlewares } from "./admin/content/entries/middlewares"
import { adminFormMessagesMiddlewares } from "./admin/content/form-messages/middlewares"
import { adminImagesMiddlewares } from "./admin/content/images/middlewares"
import { adminLinksMiddlewares } from "./admin/content/links/middlewares"
import { adminPlacementsMiddlewares } from "./admin/content/placements/middlewares"
import { adminProductsMiddlewares } from "./admin/content/products/middlewares"
import { storeEntriesMiddlewares } from "./store/content/entries/middlewares"
import { storeFormsMiddlewares } from "./store/content/forms/middlewares"
import { storeHomeMiddlewares } from "./store/content/home/middlewares"
import { storeMenusMiddlewares } from "./store/content/menus/middlewares"
import { storePreviewMiddlewares } from "./store/content/preview/middlewares"
import { storeProductsMiddlewares } from "./store/content/products/middlewares"
import { storeRedirectsMiddlewares } from "./store/content/redirects/middlewares"
import { storeSettingsMiddlewares } from "./store/content/settings/middlewares"

export default defineMiddlewares({
  routes: [
    ...adminEntriesMiddlewares,
    ...adminFormMessagesMiddlewares,
    ...adminImagesMiddlewares,
    ...adminLinksMiddlewares,
    ...adminPlacementsMiddlewares,
    ...adminProductsMiddlewares,
    ...storeEntriesMiddlewares,
    ...storeFormsMiddlewares,
    ...storeHomeMiddlewares,
    ...storeMenusMiddlewares,
    ...storePreviewMiddlewares,
    ...storeProductsMiddlewares,
    ...storeRedirectsMiddlewares,
    ...storeSettingsMiddlewares,
  ],
})
