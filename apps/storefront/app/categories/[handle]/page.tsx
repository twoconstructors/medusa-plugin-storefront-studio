import { ListingPage, listingMetadata } from "../../../components/listing-page"

type Props = PageProps<"/categories/[handle]">

const categoryOf = async ({ params }: Props) => ({
  kind: "category" as const,
  handle: (await params).handle,
  locale: "",
})

export const generateMetadata = async (props: Props) =>
  listingMetadata(await categoryOf(props))

export default async function Category(props: Props) {
  return (
    <ListingPage
      {...await categoryOf(props)}
      query={await props.searchParams}
    />
  )
}
