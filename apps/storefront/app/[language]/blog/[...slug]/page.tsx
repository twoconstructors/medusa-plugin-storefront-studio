import { postMetadata, PostPage } from "../../../../components/blog-page"
import { LivePage, livePageMetadata } from "../../../../components/live-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/blog/[...slug]">

const find = async ({ params }: Props) => {
  const { language, slug } = await params
  const locale = await languageAt(language)
  return locale === null
    ? { parts: [language, "blog", ...slug].map(decodeURIComponent) }
    : { found: { slug, locale } }
}

export const generateMetadata = async (props: Props) => {
  const { found, parts } = await find(props)
  return found ? postMetadata(found) : livePageMetadata(parts)
}

/**
 * A post in a language, such as `/lv/blog/linu-kopsana`, or a page whose address
 * looks like one, such as `/about/blog/care`.
 */
export default async function PostOrPage(props: Props) {
  const { found, parts } = await find(props)
  if (!found) {
    return <LivePage parts={parts} query={await props.searchParams} />
  }
  return <PostPage {...found} query={await props.searchParams} />
}
