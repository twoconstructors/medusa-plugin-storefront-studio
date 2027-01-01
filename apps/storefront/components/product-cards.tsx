import type { LinkTo } from "../lib/languages"
import { priceOf, type Product } from "../lib/products"

type Props = { products: Product[]; linkTo: LinkTo }

/** Products beside each other, each of which leads to its page. */
export const ProductCards = ({ products, linkTo }: Props) => (
  <ul className="product-cards">
    {products.map((product) => (
      <li key={product.id}>
        <a href={linkTo(`/products/${encodeURIComponent(product.handle)}`)}>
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
)
