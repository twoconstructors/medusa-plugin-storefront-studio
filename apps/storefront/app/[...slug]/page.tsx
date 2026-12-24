import { notFound, redirect } from "next/navigation"
import { PageContent } from "../../components/page-content"
import { getPage } from "../../lib/content"
import { metadataOf } from "../../lib/metadata"

type Props = PageProps<"/[...slug]">

export async function generateMetadata({ params }: Props) {
  return metadataOf(await getPage(await slugOf(params)))
}

export default async function ContentPage({ params }: Props) {
  const page = await getPage(await slugOf(params))
  if (!page) {
    notFound()
  }
  if (page.is_homepage) {
    redirect("/")
  }
  return <PageContent page={page} />
}

/** An address is one text, which can have slashes. Next.js leaves it encoded. */
async function slugOf(params: Props["params"]): Promise<string> {
  const { slug } = await params
  return slug.map(decodeURIComponent).join("/")
}
