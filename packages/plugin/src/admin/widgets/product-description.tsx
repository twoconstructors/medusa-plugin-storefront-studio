import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { ComponentProps } from "react"
import { ProductSection } from "../components/product-section"

const ProductDescriptionWidget = ({
  data,
}: {
  data: ComponentProps<typeof ProductSection>["product"]
}) => (
  // Medusa keeps its page while it goes from one product to another.
  <ProductSection key={data.id} product={data} />
)

export const config = defineWidgetConfig({
  zone: "product.details",
  // Medusa keeps where a user has put it on the page under this name.
  id: "storefront-studio-product-description",
})

export default ProductDescriptionWidget
