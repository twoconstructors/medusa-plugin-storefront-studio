import { ListingPage, listingMetadata } from "../../../../components/listing-page"
import { visitorLocale } from "../../../../lib/languages"

type Props = PageProps<"/[locale]/categories/[handle]">

const categoryOf = async ({ params }: Props) => ({
  kind: "category" as const,
  handle: (await params).handle,
  locale: await visitorLocale(),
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
