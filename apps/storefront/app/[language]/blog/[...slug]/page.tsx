import { postMetadata, PostPage } from "../../../../components/blog-page"
import { languageAt } from "../../../../lib/languages"

type Props = PageProps<"/[language]/blog/[...slug]">

const postOf = async ({ params }: Props) => {
  const { language, slug } = await params
  return { slug, locale: await languageAt(language) }
}

export const generateMetadata = async (props: Props) =>
  postMetadata(await postOf(props))

/** A post in a language, such as `/lv/blog/linu-kopsana`. */
export default async function Post(props: Props) {
  return <PostPage {...await postOf(props)} />
}
