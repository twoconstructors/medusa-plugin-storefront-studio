import { MedusaError } from "@medusajs/framework/utils"
import { contentTypes, type Definition } from "../../definitions"

export function contentTypeOf(type: string): Definition {
  const definition = contentTypes.get(type)
  if (!definition) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `There is no content type "${type}".`
    )
  }
  return definition
}
