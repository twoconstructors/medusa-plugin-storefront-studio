/** A module of a store that has some of its models where Medusa does not look. */
import { MedusaService, Module } from "@medusajs/framework/utils"
import { DeepLine, InIndex, Note, NoteLine } from "./models"

class NotesService extends MedusaService({
  DeepLine,
  InIndex,
  Note,
  NoteLine,
}) {}

export default Module("blocks", { service: NotesService })
