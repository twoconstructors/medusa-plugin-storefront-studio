import { LivePage, livePageMetadata } from "../../../../components/live-page"
import {
  ProductPage,
  productMetadata,
} from "../../../../components/product-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/products/[handle]">

const find = async ({ params }: Props) => {
  const { language, handle } = await params
  const locale = await languageAt(language)
  return locale === null
    ? { parts: [language, "products", handle].map(decodeURIComponent) }
    : { product: { handle, locale } }
}

export const generateMetadata = async (props: Props) => {
  const { product, parts } = await find(props)
  return product ? productMetadata(product) : livePageMetadata(parts)
}

/**
 * A product in a language, such as `/lv/products/towel`, or a page whose address
 * looks like one, such as `/about/products/care`.
 */
export default async function ProductOrPage(props: Props) {
  const { product, parts } = await find(props)
  const query = await props.searchParams
  return product ? (
    <ProductPage {...product} query={query} />
  ) : (
    <LivePage parts={parts} query={query} />
  )
}
