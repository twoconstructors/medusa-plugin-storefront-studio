import type { Block, ProductGridFields } from "medusa-storefront-studio-react"
import { getProducts, type Product } from "../lib/products"

/** Without any product to show, its heading is left out too. */
export async function ProductGrid({ fields }: Block<ProductGridFields>) {
  const products = await getProducts(fields)
  if (products.length === 0) {
    return null
  }
  return (
    <section className="product-grid">
      {fields.heading && <h2>{fields.heading}</h2>}
      <ul>
        {products.map((product) => (
          <li key={product.id}>
            {product.thumbnail ? (
              // The title below it says what it shows.
              <img src={product.thumbnail} alt="" />
            ) : (
              <div className="no-image" />
            )}
            <p>{product.title}</p>
            <p>{priceOf(product)}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The lowest price of its variants, or `null` when none has one. */
function priceOf({ variants = [] }: Product): string | null {
  const [lowest] = variants
    .flatMap(({ calculated_price: price }) =>
      price?.currency_code && price.calculated_amount !== null
        ? { amount: price.calculated_amount, currency: price.currency_code }
        : []
    )
    .sort((a, b) => a.amount - b.amount)
  return lowest
    ? new Intl.NumberFormat("en", {
        style: "currency",
        currency: lowest.currency,
      }).format(lowest.amount)
    : null
}
