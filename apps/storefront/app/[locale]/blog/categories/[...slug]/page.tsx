import {
  categoryMetadata,
  CategoryPage,
} from "../../../../../components/blog-page"
import { visitorLocale } from "../../../../../lib/languages"

type Props = PageProps<"/[locale]/blog/categories/[...slug]">

const categoryOf = async ({ params, searchParams }: Props) => ({
  slug: (await params).slug,
  locale: await visitorLocale(),
  query: await searchParams,
})

export const generateMetadata = async (props: Props) =>
  categoryMetadata(await categoryOf(props))

/** Where the plugin's option `paths` says that a category of posts is. */
export default async function Category(props: Props) {
  return <CategoryPage {...await categoryOf(props)} />
}
