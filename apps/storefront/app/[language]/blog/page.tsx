import { blogMetadata, BlogPage } from "../../../components/blog-page"
import { LivePage, livePageMetadata } from "../../../components/live-page"
import { languageAt } from "../../../lib/languages"

type Props = PageProps<"/[language]/blog">

const find = async ({ params }: Props) => {
  const { language } = await params
  const locale = await languageAt(language)
  return locale === null
    ? { parts: [language, "blog"].map(decodeURIComponent) }
    : { found: { locale } }
}

export const generateMetadata = async (props: Props) => {
  const { found, parts } = await find(props)
  return found ? blogMetadata(found) : livePageMetadata(parts)
}

/**
 * The blog in a language, such as `/lv/blog`, or a page whose address
 * looks like one, such as `/about/blog`.
 */
export default async function BlogOrPage(props: Props) {
  const { found, parts } = await find(props)
  if (!found) {
    return <LivePage parts={parts} query={await props.searchParams} />
  }
  const { page } = await props.searchParams
  return <BlogPage {...found} page={page} />
}
