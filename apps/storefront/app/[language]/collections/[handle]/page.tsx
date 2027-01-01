import {
  ListingPage,
  listingMetadata,
} from "../../../../components/listing-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/collections/[handle]">

const collectionOf = async ({ params }: Props) => {
  const { language, handle } = await params
  return {
    kind: "collection" as const,
    handle,
    locale: await languageAt(language),
  }
}

export const generateMetadata = async (props: Props) =>
  listingMetadata(await collectionOf(props))

/** A collection in a language, such as `/lv/collections/summer`. */
export default async function Collection(props: Props) {
  return <ListingPage {...await collectionOf(props)} />
}
