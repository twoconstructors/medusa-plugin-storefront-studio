import { LivePage, livePageMetadata } from "../../components/live-page"

type Props = PageProps<"/[...slug]">

export const generateMetadata = async ({ params }: Props) =>
  livePageMetadata(await partsOf(params))

/** A page, also in a language, and the homepage in a language. */
export default async function ContentPage({ params, searchParams }: Props) {
  return (
    <LivePage parts={await partsOf(params)} query={await searchParams} />
  )
}

/** An address is one text, which can have slashes. Next.js leaves it encoded. */
async function partsOf(params: Props["params"]): Promise<string[]> {
  return (await params).slug.map(decodeURIComponent)
}
