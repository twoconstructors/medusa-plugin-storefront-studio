import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { decodedPart } from "../lib/address"
import { getSettings } from "../lib/content"
import { metadataOf } from "../lib/metadata"
import { getProductPage } from "../lib/product-page"
import { ProductContent } from "./product-content"

type Props = {
  /** As it is in the address. */
  handle: string
  /** The language, or `""` for the original. `null` for one that there is not. */
  locale: string | null
}

export async function productMetadata(props: Props): Promise<Metadata> {
  const found = await find(props)
  const settings = await getSettings(found?.locale ?? props.locale ?? "")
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
    settings
  )
}

export async function ProductPage(props: Props) {
  const found = await find(props)
  if (!found) {
    notFound()
  }
  return <ProductContent {...found} />
}

async function find({ handle: encoded, locale }: Props) {
  const handle = decodedPart(encoded)
  return handle === null || locale === null
    ? null
    : await getProductPage(handle, locale)
}
