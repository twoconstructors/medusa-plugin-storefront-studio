import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ProductContent } from "../../../components/product-content"
import { decodedPart, textOf } from "../../../lib/address"
import { getProductPage } from "../../../lib/product-page"

type Props = PageProps<"/products/[handle]">

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await find(props)
  return found
    ? {
        title: found.product.title,
        description: found.product.description || undefined,
      }
    : {}
}

/** `locale` in the query names a language, such as `/products/towel?locale=de-DE`. */
export default async function ProductPage(props: Props) {
  const found = await find(props)
  if (!found) {
    notFound()
  }
  return <ProductContent product={found.product} entry={found.entry} />
}

async function find({ params, searchParams }: Props) {
  const handle = decodedPart((await params).handle)
  const { locale } = await searchParams
  return handle === null ? null : await getProductPage(handle, textOf(locale))
}
