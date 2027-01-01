import { shopMetadata, ShopPage } from "../../../../components/shop-page"
import { LivePage, livePageMetadata } from "../../../../components/live-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/locations/[...slug]">

const find = async ({ params }: Props) => {
  const { language, slug } = await params
  const locale = await languageAt(language)
  return locale === null
    ? { parts: [language, "locations", ...slug].map(decodeURIComponent) }
    : { found: { slug, locale } }
}

export const generateMetadata = async (props: Props) => {
  const { found, parts } = await find(props)
  return found ? shopMetadata(found) : livePageMetadata(parts)
}

/**
 * A shop in a language, such as `/lv/locations/riga`, or a page whose address
 * looks like one, such as `/about/locations/riga`.
 */
export default async function ShopOrPage(props: Props) {
  const { found, parts } = await find(props)
  if (!found) {
    return <LivePage parts={parts} query={await props.searchParams} />
  }
  return <ShopPage {...found} query={await props.searchParams} />
}
