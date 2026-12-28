import { RichText, type ProductEntry } from "medusa-storefront-studio-react"
import type { PreviewProduct } from "../lib/content"
import { priceOf, type Product } from "../lib/products"
import { Blocks } from "./blocks"

type Props = {
  /** `null` in the preview of one that visitors cannot see yet. */
  product: Product | null
  /** `null` when nobody has published a rich description. */
  entry: ProductEntry | PreviewProduct | null
}

/** The same for a live product and a preview, so that they never differ. */
export function ProductContent({ product, entry }: Props) {
  const description = entry?.fields.description
  return (
    <main>
      {product && (
        <header className="product">
          {product.thumbnail && (
            <img src={product.thumbnail} alt={product.title} />
          )}
          <h1>{product.title}</h1>
          <p>{priceOf(product)}</p>
        </header>
      )}
      {description ? (
        <RichText content={description} />
      ) : (
        product?.description && (
          <p className="plain-description">{product.description}</p>
        )
      )}
      {entry && <Blocks blocks={entry.blocks} />}
    </main>
  )
}
