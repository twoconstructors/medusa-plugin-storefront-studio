import { notFound, redirect } from "next/navigation"
import { PageContent } from "../../components/page-content"
import { getPage, getSettings } from "../../lib/content"
import { pageMetadata } from "../../lib/metadata"

type Props = PageProps<"/[...slug]">

export async function generateMetadata({ params }: Props) {
  const slug = await slugOf(params)
  return pageMetadata(...(await Promise.all([getPage(slug), getSettings("")])))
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
