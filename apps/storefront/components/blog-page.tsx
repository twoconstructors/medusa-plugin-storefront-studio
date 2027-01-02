import { notFound, permanentRedirect } from "next/navigation"
import { decodedPart } from "../lib/address"
import { getCategory, getPost, getPosts } from "../lib/blog"
import { getSettings } from "../lib/content"
import { linksIn } from "../lib/languages"
import { metadataOf, pageMetadata } from "../lib/metadata"
import { movedOrMissing, type Query } from "../lib/moved"
import { alternatesOf, versionsAt } from "../lib/versions"
import { CategoryContent } from "./category-content"
import { PostContent } from "./post-content"
import { PostList } from "./post-list"
import { SiteFrame } from "./site-frame"

type InLanguage = {
  /** The language, or `""` for the original. */
  locale: string
}
type AtAddress = InLanguage & {
  /** The parts of its address, as Next.js gives them. */
  slug: string[]
}
type Asked = {
  /** What is after the `?` of the address. */
  query: Query
}
type Paged = {
  /** From the address, such as `2`. The first page has none. */
  page: string | string[] | undefined
}

/** What is at the address, in the language. */
async function find<Found>(
  { slug: parts, locale }: AtAddress,
  get: (slug: string, locale: string) => Promise<Found | null>
): Promise<Found | null> {
  const slug = decodedPart(parts.join("/"))
  return slug === null ? null : await get(slug, locale)
}

/** What to do for an address below `start` without an entry. */
async function moved(
  start: string,
  { slug: parts, locale, query }: AtAddress & Asked
): Promise<never> {
  const slug = decodedPart(parts.join("/"))
  return slug === null
    ? notFound()
    : await movedOrMissing(`${start}/${slug}`, locale, query)
}

/** The number of a page of a list. Anything else is no address of ours. */
function pageOf({ page }: Paged): number {
  if (page === undefined) {
    return 1
  }
  if (typeof page !== "string" || !/^[1-9]\d{0,5}$/.test(page)) {
    notFound()
  }
  return Number(page)
}

/** The posts of a page of a list. Only the first one can have none. */
async function postsOn(query: Parameters<typeof getPosts>[0]) {
  const posts = await getPosts(query)
  if (query.page > 1 && posts.entries.length === 0) {
    notFound()
  }
  return posts
}

export const postMetadata = async (props: AtAddress) =>
  pageMetadata(await find(props, getPost), await getSettings(props.locale))

export async function PostPage(props: AtAddress & Asked) {
  const post = await find(props, getPost)
  if (!post) {
    return await moved("/blog", props)
  }
  // The originals are written in it, and have no language before their address.
  if (props.locale && post.alternates[0]?.locale === props.locale) {
    permanentRedirect(`/blog/${post.slug}`)
  }
  return <PostContent post={post} locale={props.locale} />
}

export const categoryMetadata = async (props: AtAddress & Asked) =>
  pageMetadata(
    await find(props, getCategory),
    await getSettings(props.locale),
    pageOf({ page: props.query.page })
  )

/** A category with its posts. */
export async function CategoryPage(props: AtAddress & Asked) {
  const category = await find(props, getCategory)
  if (!category) {
    return await moved("/blog/categories", props)
  }
  const { locale } = props
  if (locale !== "" && category.alternates[0]?.locale === locale) {
    permanentRedirect(`/blog/categories/${category.slug}`)
  }
  const page = pageOf({ page: props.query.page })
  const [posts, linkTo] = await Promise.all([
    postsOn({ locale, category: category.slug, page }),
    linksIn(locale),
  ])
  return (
    <CategoryContent category={category} locale={locale}>
      <PostList
        posts={posts}
        page={page}
        path={linkTo(`/blog/categories/${category.slug}`)}
        locale={locale}
        linkTo={linkTo}
      />
    </CategoryContent>
  )
}

const TITLE = "Blog"

export async function blogMetadata({ locale, ...paged }: InLanguage & Paged) {
  const settings = await getSettings(locale)
  return metadataOf(
    { title: TITLE, description: "", image: null },
    settings,
    alternatesOf(await versionsAt("/blog", locale), locale, pageOf(paged))
  )
}

/** All posts that are live, the newest first. */
export async function BlogPage({ locale, ...paged }: InLanguage & Paged) {
  const page = pageOf(paged)
  const [posts, linkTo, versions] = await Promise.all([
    postsOn({ locale, page }),
    linksIn(locale),
    versionsAt("/blog", locale),
  ])
  return (
    <SiteFrame locale={locale} languages={{ versions, locale }}>
      <main>
        <h1>{TITLE}</h1>
        <PostList
          posts={posts}
          page={page}
          path={linkTo("/blog")}
          locale={locale}
          linkTo={linkTo}
        />
      </main>
    </SiteFrame>
  )
}
