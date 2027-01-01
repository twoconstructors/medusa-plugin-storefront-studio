import { postMetadata, PostPage } from "../../../components/blog-page"

type Props = PageProps<"/blog/[...slug]">

const postOf = async ({ params }: Props) => ({
  slug: (await params).slug,
  locale: "",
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
