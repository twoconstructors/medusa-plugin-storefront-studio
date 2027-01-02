import { configureStoreSearch, defineMiddlewares } from '@medusajs/framework/http'
import { z } from '@medusajs/framework/zod'

// The product index declares filterable `status` and `sales_channel_ids`, so
// the route narrows it to published products in the key's sales channels.
export default defineMiddlewares({
  routes: [
    {
      // What a check of the store's own would get from its contact form.
      method: ['POST'],
      matcher: '/store/content/forms/:entry_id/:block_id',
      additionalDataValidator: { captcha: z.string().optional() },
    },
    {
      method: ['POST'],
      matcher: '/store/search',
      middlewares: [
        configureStoreSearch({
          allowed_indexes: {
            product: true,
          },
        }),
      ],
    },
  ],
})
