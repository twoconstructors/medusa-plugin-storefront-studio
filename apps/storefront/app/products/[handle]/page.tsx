import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ProductContent } from "../../../components/product-content"
import { getDescription } from "../../../lib/content"
import { getProduct } from "../../../lib/products"

type Props = PageProps<"/products/[handle]">

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getProduct(await handleOf(params))
  return product
    ? { title: product.title, description: product.description || undefined }
    : {}
}

export default async function ProductPage({ params }: Props) {
  const product = await getProduct(await handleOf(params))
  if (!product) {
    notFound()
  }
  return (
    <ProductContent
      product={product}
      entry={await getDescription(product.id)}
    />
  )
}

/** Next.js leaves it encoded. */
const handleOf = async (params: Props["params"]) =>
  decodeURIComponent((await params).handle)
