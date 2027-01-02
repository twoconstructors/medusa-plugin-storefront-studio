import { LivePage, livePageMetadata } from "../../../components/live-page"
import { visitorLocale } from "../../../lib/languages"

type Props = PageProps<"/[locale]/[...slug]">

/** An address is one text, which can have slashes. Next.js leaves it encoded. */
const pageOf = async ({ params }: Props) => ({
  slug: (await params).slug.map(decodeURIComponent).join("/"),
  locale: await visitorLocale(),
})

export const generateMetadata = async (props: Props) =>
  livePageMetadata(await pageOf(props))

export default async function ContentPage(props: Props) {
  return <LivePage {...await pageOf(props)} query={await props.searchParams} />
}
