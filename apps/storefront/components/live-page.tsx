import { permanentRedirect, redirect } from "next/navigation"
import {
  getHomepage,
  getPage,
  getSettings,
  type Page,
} from "../lib/content"
import { languageAt, prefixOf } from "../lib/languages"
import { pageMetadata } from "../lib/metadata"
import { movedOrMissing, type Query } from "../lib/moved"
import { PageContent } from "./page-content"

/** What an address leads to: `["lv", "par-mums"]`, or `[]` for the homepage. */
async function find(parts: string[]) {
  const [first, ...others] = parts
  const locale = first === undefined ? null : await languageAt(first)
  const slug = (locale === null ? parts : others).join("/")
  const page = await (slug === ""
    ? getHomepage(locale ?? "")
    : getPage(slug, locale ?? ""))
  return { page, slug, locale: locale ?? "" }
}

export async function livePageMetadata(parts: string[]) {
  const { page, locale } = await find(parts)
  return pageMetadata(page, await getSettings(locale))
}

/** A page or the homepage, in the language that its address starts with. */
export async function LivePage({
  parts,
  query,
}: {
  parts: string[]
  query: Query
}) {
  const { page, slug, locale } = await find(parts)
  if (!page) {
    return await movedOrMissing(`/${slug}`, locale, query)
  }
  // The originals are written in it, and have no language before their address.
  if (locale !== "" && originalOf(page) === locale) {
    permanentRedirect(`/${slug}`)
  }
  if (page.is_homepage && slug !== "") {
    redirect((await prefixOf(locale)) || "/")
  }
  return <PageContent page={page} locale={locale} />
}

const originalOf = ({ alternates }: Page) => alternates[0]?.locale
