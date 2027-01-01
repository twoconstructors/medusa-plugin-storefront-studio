import { MedusaService } from "@medusajs/framework/utils"
import { OpeningHours } from "./models/opening-hours"
import { ShopLocation } from "./models/shop-location"

/** The tables of the store's shop locations, which the plugin reads and writes. */
export default class LocationsService extends MedusaService({
  OpeningHours,
  ShopLocation,
}) {}
