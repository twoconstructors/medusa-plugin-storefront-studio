import {
  categoryMetadata,
  CategoryPage,
} from "../../../../../components/blog-page"
import { LivePage, livePageMetadata } from "../../../../../components/live-page"
import { languageAt } from "../../../../../lib/languages"

type Props = PageProps<"/[language]/blog/categories/[...slug]">

const find = async ({ params }: Props) => {
  const { language, slug } = await params
  const locale = await languageAt(language)
  return locale === null
    ? { parts: [language, "blog", "categories", ...slug].map(decodeURIComponent) }
    : { found: { slug, locale } }
}

export const generateMetadata = async (props: Props) => {
  const { found, parts } = await find(props)
  return found ? categoryMetadata(found) : livePageMetadata(parts)
}

/**
 * A category in a language, such as `/lv/blog/categories/darbnica`, or a page whose address
 * looks like one, such as `/about/blog/categories/care`.
 */
export default async function CategoryOrPage(props: Props) {
  const { found, parts } = await find(props)
  if (!found) {
    return <LivePage parts={parts} query={await props.searchParams} />
  }
  return <CategoryPage {...found} query={await props.searchParams} />
}
