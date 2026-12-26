import { define } from "../define"
import { field } from "../fields"

export const productGridBlock = define({
  type: "product_grid",
  label: "Product grid",
  description: "Products you pick, or one collection",
  model: "StorefrontStudioProductGrid",
  fields: {
    heading: field.text(),
    source: field.select({
      label: "Products",
      options: [
        { value: "products", label: "Chosen products" },
        { value: "collection", label: "A collection" },
      ],
    }),
    products: field.products({
      label: "Chosen products",
      required: true,
      onlyWhen: { field: "source", value: "products" },
    }),
    collection: field.collection({
      required: true,
      onlyWhen: { field: "source", value: "collection" },
    }),
    limit: field.number({ min: 1, max: 100, default: 8 }),
  },
})
