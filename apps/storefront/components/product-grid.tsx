import type { Block, ProductGridFields } from "medusa-storefront-studio-react"
import { getProducts, priceOf } from "../lib/products"

type Props = Block<ProductGridFields> & {
  /** The language of the content that has the grid, or `""` for the original. */
  locale: string
}

/** Without any product to show, its heading is left out too. */
export async function ProductGrid({ fields, locale }: Props) {
  const products = await getProducts(fields, locale)
  if (products.length === 0) {
    return null
  }
  const query = locale && `?${new URLSearchParams({ locale })}`
  return (
    <section className="product-grid">
      {fields.heading && <h2>{fields.heading}</h2>}
      <ul>
        {products.map((product) => (
          <li key={product.id}>
            <a href={`/products/${encodeURIComponent(product.handle)}${query}`}>
              {product.thumbnail ? (
                // The title below it says what it shows.
                <img src={product.thumbnail} alt="" />
              ) : (
                <div className="no-image" />
              )}
              <p>{product.title}</p>
              <p>{priceOf(product)}</p>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
