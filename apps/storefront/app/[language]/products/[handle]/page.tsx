import {
  ProductPage,
  productMetadata,
} from "../../../../components/product-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/products/[handle]">

const productOf = async ({ params }: Props) => {
  const { language, handle } = await params
  return { handle, locale: await languageAt(language) }
}

export const generateMetadata = async (props: Props) =>
  productMetadata(await productOf(props))

/** A product in a language, such as `/lv/products/towel`. */
export default async function Product(props: Props) {
  return <ProductPage {...await productOf(props)} />
}
