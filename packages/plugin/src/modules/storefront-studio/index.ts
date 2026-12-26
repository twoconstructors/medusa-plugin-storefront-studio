import { Module } from "@medusajs/framework/utils"
import checkStoreModules from "./check-store-modules"
import StorefrontStudioService from "./service"

export type { StorefrontStudioService }

export const STOREFRONT_STUDIO_MODULE = "storefrontStudio"

export default Module(STOREFRONT_STUDIO_MODULE, {
  service: StorefrontStudioService,
  loaders: [checkStoreModules],
})
