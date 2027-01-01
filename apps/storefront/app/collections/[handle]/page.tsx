import { ListingPage, listingMetadata } from "../../../components/listing-page"

type Props = PageProps<"/collections/[handle]">

const collectionOf = async ({ params }: Props) => ({
  kind: "collection" as const,
  handle: (await params).handle,
  locale: "",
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
