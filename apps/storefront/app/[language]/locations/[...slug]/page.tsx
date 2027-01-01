import { shopMetadata, ShopPage } from "../../../../components/shop-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/locations/[...slug]">

const shopOf = async ({ params }: Props) => {
  const { language, slug } = await params
  return { slug, locale: await languageAt(language) }
}

export const generateMetadata = async (props: Props) =>
  shopMetadata(await shopOf(props))

/** A shop in a language, such as `/lv/locations/riga`. */
export default async function Shop(props: Props) {
  return <ShopPage {...await shopOf(props)} />
}
