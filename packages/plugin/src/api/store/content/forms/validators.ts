import { z } from "@medusajs/framework/zod"
import { WithAdditionalData } from "@medusajs/medusa/api/utils/validators"
import { channelQuery } from "../../../utils/store-channels"

export const StoreSubmitFormParams = z.object(channelQuery)
export type StoreSubmitFormParams = z.infer<typeof StoreSubmitFormParams>

/**
 * What a store's own check needs beside the fields. Anything, or what the store asks
 * for with `additionalDataValidator` in its middlewares, as on Medusa's own routes.
 */
export const StoreFormAdditionalData = WithAdditionalData(z.object({}))
