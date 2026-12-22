import { MedusaService } from "@medusajs/framework/utils"
import * as models from "./models"

export default class StorefrontStudioService extends MedusaService({
  ...models,
}) {}
