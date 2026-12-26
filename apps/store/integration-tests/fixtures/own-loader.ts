/** A module that loads its models itself, and has no folder for them. */
import { MedusaService, Module } from "@medusajs/framework/utils"
import { InIndex } from "./notes/models"

class OwnLoaderService extends MedusaService({ InIndex }) {}

async function containerLoader() {}

export default Module("blocks", {
  service: OwnLoaderService,
  loaders: [containerLoader],
})
