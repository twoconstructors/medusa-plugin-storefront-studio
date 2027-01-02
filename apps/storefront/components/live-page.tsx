import { permanentRedirect, redirect } from "next/navigation"
import { getHomepage, getPage, getSettings } from "../lib/content"
import { prefixOf } from "../lib/languages"
import { pageMetadata } from "../lib/metadata"
import { movedOrMissing, type Query } from "../lib/moved"
import { PageContent } from "./page-content"

type Props = {
  /** The whole address of the page, decoded, or `""` for the homepage. */
  slug: string
  /** The language that the visitor is in, or `""` for the original. */
  locale: string
}

const find = ({ slug, locale }: Props) =>
  slug === "" ? getHomepage(locale) : getPage(slug, locale)

export const livePageMetadata = async (props: Props) =>
  pageMetadata(await find(props), await getSettings(props.locale))

/** A page or the homepage, in the visitor's language. */
export async function LivePage({ query, ...props }: Props & { query: Query }) {
  const { slug, locale } = props
  const page = await find(props)
  if (!page) {
    return await movedOrMissing(`/${slug}`, locale, query)
  }
  // The originals are written in it, and have no language before their address.
  if (locale !== "" && page.alternates[0]?.locale === locale) {
    permanentRedirect(`/${slug}`)
  }
  if (page.is_homepage && slug !== "") {
    redirect((await prefixOf(locale)) || "/")
  }
  return <PageContent page={page} locale={locale} />
}
