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
        {
          value: "products",
          label: "Chosen products",
          description: "You pick them and set their order",
        },
        {
          value: "collection",
          label: "A collection",
          description: "Always shows what’s in it now",
        },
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
    limit: field.number({
      description: "How many products to show at most",
      min: 1,
      max: 100,
      default: 8,
    }),
  },
})
