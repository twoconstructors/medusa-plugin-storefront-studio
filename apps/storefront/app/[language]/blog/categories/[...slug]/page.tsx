import {
  categoryMetadata,
  CategoryPage,
} from "../../../../../components/blog-page"
import { languageAt } from "../../../../../lib/languages"

type Props = PageProps<"/[language]/blog/categories/[...slug]">

const categoryOf = async ({ params }: Props) => {
  const { language, slug } = await params
  return { slug, locale: await languageAt(language) }
}

export const generateMetadata = async (props: Props) =>
  categoryMetadata(await categoryOf(props))

/** A category in a language, such as `/lv/blog/categories/darbnica`. */
export default async function Category(props: Props) {
  const { page } = await props.searchParams
  return <CategoryPage {...await categoryOf(props)} page={page} />
}
