import {
  ListingPage,
  listingMetadata,
} from "../../../../components/listing-page"
import { LivePage, livePageMetadata } from "../../../../components/live-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/collections/[handle]">

const find = async ({ params }: Props) => {
  const { language, handle } = await params
  const locale = await languageAt(language)
  return locale === null
    ? { parts: [language, "collections", handle].map(decodeURIComponent) }
    : { found: { kind: "collection" as const, handle, locale } }
}

export const generateMetadata = async (props: Props) => {
  const { found, parts } = await find(props)
  return found ? listingMetadata(found) : livePageMetadata(parts)
}

/**
 * A collection in a language, such as `/lv/collections/summer`, or a page whose address
 * looks like one, such as `/about/collections/care`.
 */
export default async function CollectionOrPage(props: Props) {
  const { found, parts } = await find(props)
  if (!found) {
    return <LivePage parts={parts} query={await props.searchParams} />
  }
  return <ListingPage {...found} query={await props.searchParams} />
}
