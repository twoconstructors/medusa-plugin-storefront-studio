import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import * as models from "./models"

const Generated = MedusaService({ ...models })

/** The methods that Medusa generates for writing the rows of a model. */
type GeneratedWrite =
  `${"create" | "update" | "delete" | "softDelete" | "restore"}StorefrontStudio${string}`

const GENERATED_WRITE =
  /^(create|update|delete|softDelete|restore)StorefrontStudio/

/**
 * Medusa's service for the models, without the methods that write. They know none of
 * the rules between the tables, such as that a live entry has its rows, its address and
 * a version, so each of them fails. Those that read are there as in every module.
 */
export const GeneratedService = Generated as unknown as Pick<
  typeof Generated,
  "$modelObjects"
> &
  (new (
    ...args: ConstructorParameters<typeof Generated>
  ) => Omit<InstanceType<typeof Generated>, GeneratedWrite>)

for (const name of Object.getOwnPropertyNames(Generated.prototype)) {
  if (GENERATED_WRITE.test(name)) {
    Object.defineProperty(Generated.prototype, name, {
      configurable: true,
      writable: true,
      value: async () => {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          `Storefront Studio's "${name}" is switched off, because it would skip the checks of content. Use the workflows of the plugin.`
        )
      },
    })
  }
}
