import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { ComponentProps } from "react"
import { RecordSection } from "../components/record-section"

const ProductDescriptionWidget = ({
  data,
}: {
  data: Omit<ComponentProps<typeof RecordSection>["record"], "kind">
}) => (
  // Medusa keeps its page while it goes from one product to another.
  <RecordSection key={data.id} record={{ ...data, kind: "product" }} />
)

export const config = defineWidgetConfig({
  zone: "product.details",
  // Medusa keeps where a user has put it on the page under this name.
  id: "storefront-studio-product-description",
})

export default ProductDescriptionWidget
