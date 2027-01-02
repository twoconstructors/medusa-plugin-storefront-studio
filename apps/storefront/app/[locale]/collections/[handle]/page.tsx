import { ListingPage, listingMetadata } from "../../../../components/listing-page"
import { visitorLocale } from "../../../../lib/languages"

type Props = PageProps<"/[locale]/collections/[handle]">

const collectionOf = async ({ params }: Props) => ({
  kind: "collection" as const,
  handle: (await params).handle,
  locale: await visitorLocale(),
})

export const generateMetadata = async (props: Props) =>
  listingMetadata(await collectionOf(props))

export default async function Collection(props: Props) {
  return (
    <ListingPage
      {...await collectionOf(props)}
      query={await props.searchParams}
    />
  )
}
