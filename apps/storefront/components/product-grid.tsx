import type { Block, ProductGridFields } from "medusa-storefront-studio-react"
import type { InLanguage } from "./blocks"
import { getProducts } from "../lib/products"
import { ProductCards } from "./product-cards"

/** Without any product to show, its heading is left out too. */
export async function ProductGrid({
  fields,
  locale,
  linkTo,
}: Block<ProductGridFields> & InLanguage) {
  const products = await getProducts(fields, locale)
  if (products.length === 0) {
    return null
  }
  return (
    <section className="product-grid">
      {fields.heading && <h2>{fields.heading}</h2>}
      <ProductCards products={products} linkTo={linkTo} />
    </section>
  )
}
