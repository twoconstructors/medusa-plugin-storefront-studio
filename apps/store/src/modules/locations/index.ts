import { Module } from "@medusajs/framework/utils"
import LocationsService from "./service"

export const LOCATIONS_MODULE = "locations"

export default Module(LOCATIONS_MODULE, { service: LocationsService })
