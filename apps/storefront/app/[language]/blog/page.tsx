import { blogMetadata, BlogPage } from "../../../components/blog-page"
import { languageAt } from "../../../lib/languages"

type Props = PageProps<"/[language]/blog">

const localeOf = async ({ params }: Props) =>
  languageAt((await params).language)

export const generateMetadata = async (props: Props) =>
  blogMetadata({ locale: await localeOf(props) })

/** The blog in a language, such as `/lv/blog`. */
export default async function Blog(props: Props) {
  const { page } = await props.searchParams
  return <BlogPage locale={await localeOf(props)} page={page} />
}
