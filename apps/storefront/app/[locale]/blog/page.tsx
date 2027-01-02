import { blogMetadata, BlogPage } from "../../../components/blog-page"
import { visitorLocale } from "../../../lib/languages"

type Props = PageProps<"/[locale]/blog">

const listOf = async ({ searchParams }: Props) => ({
  locale: await visitorLocale(),
  page: (await searchParams).page,
})

export const generateMetadata = async (props: Props) =>
  blogMetadata(await listOf(props))

export default async function Blog(props: Props) {
  return <BlogPage {...await listOf(props)} />
}
