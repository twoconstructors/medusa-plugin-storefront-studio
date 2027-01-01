import type {
  Entry,
  EntryList,
  PostCategoryFields,
  PostFields,
  PreviewEntry,
} from "medusa-storefront-studio-react"
import { cache } from "react"
import { getEntry, getLive, localeQuery } from "./content"

export type Post = Entry<PostFields>
export type Category = Entry<PostCategoryFields>
export type PostList = EntryList<PostFields>
export type PreviewPost = PreviewEntry<PostFields> & { type: "post" }
export type PreviewCategory = PreviewEntry<PostCategoryFields> & {
  type: "post_category"
}

/** `null` when there is none. Asked once for each request and language. */
export const getPost = cache((slug: string, locale: string) =>
  getEntry<Post>(`entries/post/${encodeURIComponent(slug)}${localeQuery(locale)}`)
)

export const getCategory = cache((slug: string, locale: string) =>
  getEntry<Category>(
    `entries/post_category/${encodeURIComponent(slug)}${localeQuery(locale)}`
  )
)

/** How many posts a page of the blog has. */
export const PAGE_SIZE = 10

/**
 * The posts of one page of the blog, or of a category by its address, without their
 * blocks. Medusa has them in the order of their dates, the newest first.
 */
export async function getPosts({
  locale,
  category,
  page,
}: {
  locale: string
  category?: string
  page: number
}): Promise<PostList> {
  const query = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String((page - 1) * PAGE_SIZE),
    ...(locale !== "" && { locale }),
    ...(category !== undefined && { category }),
  })
  return (
    (await getLive<PostList>(`entries/post?${query}`)) ?? {
      // The category went offline a moment ago.
      entries: [],
      count: 0,
      offset: 0,
      limit: PAGE_SIZE,
    }
  )
}
