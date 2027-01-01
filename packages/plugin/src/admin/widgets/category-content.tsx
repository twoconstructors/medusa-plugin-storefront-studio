import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { RecordSection } from "../components/record-section"

const CategoryContentWidget = ({
  data,
}: {
  data: { id: string; name: string; description: string | null }
}) => (
  // Medusa keeps its page while it goes from one category to another.
  <RecordSection
    key={data.id}
    record={{
      kind: "category",
      id: data.id,
      title: data.name,
      description: data.description,
    }}
  />
)

export const config = defineWidgetConfig({
  // Beside the products and not below them, where a long list would hide it.
  zone: "product_category.details.side.after",
  // Medusa keeps where a user has put it on the page under this name.
  id: "storefront-studio-category-content",
})

export default CategoryContentWidget
