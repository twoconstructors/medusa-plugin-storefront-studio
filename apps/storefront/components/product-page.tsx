import type { Metadata } from "next"
import { decodedPart } from "../lib/address"
import { getSettings } from "../lib/content"
import { metadataOf } from "../lib/metadata"
import { movedOrMissing, type Query } from "../lib/moved"
import { getProductPage } from "../lib/product-page"
import { productVersions } from "../lib/products"
import { alternatesOf } from "../lib/versions"
import { ProductContent } from "./product-content"

type Props = {
  /** As it is in the address. */
  handle: string
  /** The language, or `""` for the original. */
  locale: string
}

export async function productMetadata(props: Props): Promise<Metadata> {
  const found = await find(props)
  const settings = await getSettings(found?.locale ?? props.locale)
  if (!found) {
    return metadataOf(null, settings)
  }
  const { title, description, thumbnail } = found.product
  return metadataOf(
    {
      title,
      description: description ?? "",
      // Rather than the site's image, which does not show the product.
      image: thumbnail ? { url: thumbnail, alt: title } : null,
    },
    settings,
    alternatesOf(
      await productVersions(found.product, found.locale),
      found.locale
    )
  )
}

export async function ProductPage({
  query,
  ...props
}: Props & {
  /** What is after the `?` of the address. */
  query: Query
}) {
  const found = await find(props)
  if (!found) {
    const path = `/products/${decodeURIComponent(props.handle)}`
    return await movedOrMissing(path, props.locale, query)
  }
  return <ProductContent {...found} />
}

async function find({ handle: encoded, locale }: Props) {
  const handle = decodedPart(encoded)
  return handle === null ? null : await getProductPage(handle, locale)
}
