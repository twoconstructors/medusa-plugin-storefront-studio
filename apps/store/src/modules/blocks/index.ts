import { Module } from "@medusajs/framework/utils"
import BlocksService from "./service"

export const BLOCKS_MODULE = "blocks"

export default Module(BLOCKS_MODULE, { service: BlocksService })
