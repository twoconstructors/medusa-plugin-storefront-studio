import { shopsMetadata, ShopsPage } from "../../../components/shop-page"
import { LivePage, livePageMetadata } from "../../../components/live-page"
import { languageAt } from "../../../lib/languages"

type Props = PageProps<"/[language]/locations">

const find = async ({ params }: Props) => {
  const { language } = await params
  const locale = await languageAt(language)
  return locale === null
    ? { parts: [language, "locations"].map(decodeURIComponent) }
    : { found: { locale } }
}

export const generateMetadata = async (props: Props) => {
  const { found, parts } = await find(props)
  return found ? shopsMetadata(found.locale) : livePageMetadata(parts)
}

/**
 * The shops in a language, such as `/lv/locations`, or a page whose address
 * looks like one, such as `/about/locations`.
 */
export default async function ShopsOrPage(props: Props) {
  const { found, parts } = await find(props)
  if (!found) {
    return <LivePage parts={parts} query={await props.searchParams} />
  }
  return <ShopsPage {...found} />
}
