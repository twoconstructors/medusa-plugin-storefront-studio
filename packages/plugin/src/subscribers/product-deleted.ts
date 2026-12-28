import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  ProductWorkflowEvents,
} from "@medusajs/framework/utils"
import { storefrontStudioDeleteProductDescriptionWorkflow } from "../workflows/delete-product-description"

/**
 * A product that is deleted in Medusa loses its description. Medusa sends an event
 * for each product, so one that fails does not stop the others.
 */
export default async function deleteProductDescription({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  try {
    await storefrontStudioDeleteProductDescriptionWorkflow(container).run({
      input: { product_id: data.id },
    })
  } catch (error) {
    // Medusa logs the error without the product.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `The product "${data.id}" was deleted, but its description could not be deleted.`
      )
    throw error
  }
}

export const config: SubscriberConfig = {
  event: ProductWorkflowEvents.DELETED,
  context: { subscriberId: "storefront-studio-product-deleted" },
}
