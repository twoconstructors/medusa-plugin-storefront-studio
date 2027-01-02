import { postMetadata, PostPage } from "../../../../components/blog-page"
import { visitorLocale } from "../../../../lib/languages"

type Props = PageProps<"/[locale]/blog/[...slug]">

const postOf = async ({ params }: Props) => ({
  slug: (await params).slug,
  locale: await visitorLocale(),
})

export const generateMetadata = async (props: Props) =>
  postMetadata(await postOf(props))

/** Where the plugin's option `paths` says that a post is. */
export default async function Post(props: Props) {
  return (
    <PostPage
      {...await postOf(props)}
      query={await props.searchParams}
    />
  )
}
