import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { RecordSection } from "../components/record-section"

const CollectionContentWidget = ({
  data,
}: {
  data: { id: string; title: string }
}) => (
  // Medusa keeps its page while it goes from one collection to another.
  <RecordSection
    key={data.id}
    record={{ ...data, kind: "collection" }}
  />
)

export const config = defineWidgetConfig({
  zone: "product_collection.details",
  // Medusa keeps where a user has put it on the page under this name.
  id: "storefront-studio-collection-content",
})

export default CollectionContentWidget
