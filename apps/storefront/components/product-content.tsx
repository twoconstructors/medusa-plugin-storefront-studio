import { RichText, type ProductEntry } from "medusa-storefront-studio-react"
import type { PreviewProduct } from "../lib/content"
import { linksIn } from "../lib/languages"
import { priceOf, productVersions, type Product } from "../lib/products"
import { Blocks } from "./blocks"
import { SiteFrame } from "./site-frame"

type Props = {
  /** `null` in the preview of one that visitors cannot see yet. */
  product: Product | null
  /** `null` when nobody has published a rich description. */
  entry: ProductEntry | PreviewProduct | null
  /** The language of both, or `""` for the original. */
  locale: string
  isPreview?: boolean
}

/**
 * The same for a live product and a preview, so that they never differ. Only a form
 * cannot be sent in a preview.
 */
export async function ProductContent({
  product,
  entry,
  locale,
  isPreview = false,
}: Props) {
  const linkTo = await linksIn(locale)
  const description = entry?.fields.description
  return (
    <SiteFrame
      locale={locale}
      languages={
        product
          ? { versions: await productVersions(product, locale), locale }
          : undefined
      }
    >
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
          <RichText content={description} linkTo={linkTo} />
        ) : (
          product?.description && (
            <p className="plain-description">{product.description}</p>
          )
        )}
        {entry && (
          <Blocks entry={entry} locale={locale} isPreview={isPreview} />
        )}
      </main>
    </SiteFrame>
  )
}
