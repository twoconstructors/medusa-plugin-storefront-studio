import type {
  Entry,
  EntryList,
  PostCategoryFields,
  PostFields,
  PreviewEntry,
} from "medusa-storefront-studio-react"
import { cache } from "react"
import { content } from "./content"

export type Post = Entry<PostFields>
export type Category = Entry<PostCategoryFields>
export type PostList = EntryList<PostFields>
export type PreviewPost = PreviewEntry<PostFields> & { type: "post" }
export type PreviewCategory = PreviewEntry<PostCategoryFields> & {
  type: "post_category"
}

/** `null` when there is none. Asked once for each request and language. */
export const getPost = cache((slug: string, locale: string) =>
  content.getEntry<PostFields>("post", slug, { locale })
)

export const getCategory = cache((slug: string, locale: string) =>
  content.getEntry<PostCategoryFields>("post_category", slug, { locale })
)

/** How many posts a page of the blog has. */
export const PAGE_SIZE = 10

/**
 * The posts of one page of the blog, or of a category by its address, without their
 * blocks. Medusa has them in the order of their dates, the newest first.
 */
export async function getPosts({
  page,
  ...query
}: {
  locale: string
  category?: string
  page: number
}): Promise<PostList> {
  const offset = (page - 1) * PAGE_SIZE
  const posts = await content.listEntries<PostFields>("post", {
    ...query,
    limit: PAGE_SIZE,
    offset,
  })
  // The category went offline a moment ago.
  return posts ?? { entries: [], count: 0, offset, limit: PAGE_SIZE }
}
