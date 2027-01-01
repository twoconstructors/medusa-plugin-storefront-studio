import {
  ListingPage,
  listingMetadata,
} from "../../../../components/listing-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/categories/[handle]">

const categoryOf = async ({ params }: Props) => {
  const { language, handle } = await params
  return {
    kind: "category" as const,
    handle,
    locale: await languageAt(language),
  }
}

export const generateMetadata = async (props: Props) =>
  listingMetadata(await categoryOf(props))

/** A category in a language, such as `/lv/categories/shirts`. */
export default async function Category(props: Props) {
  return <ListingPage {...await categoryOf(props)} />
}
