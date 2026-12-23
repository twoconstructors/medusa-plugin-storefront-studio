import { DmlEntity } from "@medusajs/framework/utils"
// Medusa knows the translatable columns of a model once the model is defined.
import "../modules/storefront-studio/models"

const fieldsByModel: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  DmlEntity.getTranslatableEntities().map(({ entity, fields }) => [
    entity,
    new Set(fields),
  ])
)

/** Whether the field's column is marked `translatable()` in the model. */
export function isTranslatable(model: string, field: string): boolean {
  return fieldsByModel.get(model)?.has(field) ?? false
}
