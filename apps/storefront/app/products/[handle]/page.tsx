import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ProductContent } from "../../../components/product-content"
import { decodedPart, textOf } from "../../../lib/address"
import { getSettings } from "../../../lib/content"
import { metadataOf } from "../../../lib/metadata"
import { getProductPage } from "../../../lib/product-page"

type Props = PageProps<"/products/[handle]">

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await find(props)
  const settings = await getSettings(found?.locale ?? "")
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

/** `locale` in the query names a language, such as `/products/towel?locale=de-DE`. */
export default async function ProductPage(props: Props) {
  const found = await find(props)
  if (!found) {
    notFound()
  }
  return <ProductContent {...found} />
}

async function find({ params, searchParams }: Props) {
  const handle = decodedPart((await params).handle)
  const { locale } = await searchParams
  return handle === null ? null : await getProductPage(handle, textOf(locale))
}
