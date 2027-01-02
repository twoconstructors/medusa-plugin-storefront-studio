import { defineMiddlewares } from "@medusajs/framework/http"
import { adminEntriesMiddlewares } from "./admin/content/entries/middlewares"
import { adminFormMessagesMiddlewares } from "./admin/content/form-messages/middlewares"
import { adminImagesMiddlewares } from "./admin/content/images/middlewares"
import { adminLinksMiddlewares } from "./admin/content/links/middlewares"
import { adminContentMiddlewares } from "./admin/content/middlewares"
import { adminPlacementsMiddlewares } from "./admin/content/placements/middlewares"
import { adminProductsMiddlewares } from "./admin/content/products/middlewares"
import { adminRecordsMiddlewares } from "./admin/content/records/middlewares"
import { adminRedirectsMiddlewares } from "./admin/content/redirects/middlewares"
import { storeEntriesMiddlewares } from "./store/content/entries/middlewares"
import { storeFormsMiddlewares } from "./store/content/forms/middlewares"
import { storeHomeMiddlewares } from "./store/content/home/middlewares"
import { storeMenusMiddlewares } from "./store/content/menus/middlewares"
import { storePreviewMiddlewares } from "./store/content/preview/middlewares"
import { storeRecordsMiddlewares } from "./store/content/records/middlewares"
import { storeRedirectsMiddlewares } from "./store/content/redirects/middlewares"
import { storeSettingsMiddlewares } from "./store/content/settings/middlewares"
import { shallowBody } from "./utils/nesting"

export default defineMiddlewares({
  routes: [
    // Without a method, a middleware is for every route below its path too.
    { matcher: "/admin/content", middlewares: [shallowBody] },
    { matcher: "/store/content", middlewares: [shallowBody] },
    ...adminContentMiddlewares,
    ...adminEntriesMiddlewares,
    ...adminFormMessagesMiddlewares,
    ...adminImagesMiddlewares,
    ...adminLinksMiddlewares,
    ...adminPlacementsMiddlewares,
    ...adminProductsMiddlewares,
    ...adminRecordsMiddlewares,
    ...adminRedirectsMiddlewares,
    ...storeEntriesMiddlewares,
    ...storeFormsMiddlewares,
    ...storeHomeMiddlewares,
    ...storeMenusMiddlewares,
    ...storePreviewMiddlewares,
    ...storeRecordsMiddlewares,
    ...storeRedirectsMiddlewares,
    ...storeSettingsMiddlewares,
  ],
})
