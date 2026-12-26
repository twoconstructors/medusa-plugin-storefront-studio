import { MedusaError } from "@medusajs/framework/utils"
import { contentTypes, type ContentTypeDefinition } from "../../definitions"

export function contentTypeOf(type: string): ContentTypeDefinition {
  const definition = contentTypes.get(type)
  if (!definition) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `There is no content type "${type}".`
    )
  }
  return definition
}
