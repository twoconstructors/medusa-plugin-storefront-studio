/** What the tests of the blog share. */
import { ENTRIES } from "./editor"

export const POSTS = "/storefront/posts"
export const CATEGORIES = "/storefront/categories"

type Post = (path: string, body: object) => Promise<any>

type Made = { isLive?: boolean } & Record<string, any>

async function make(post: Post, type: string, title: string, made: Made) {
  const { isLive = false, ...more } = made
  const { entry } = await post(ENTRIES, {
    type,
    title,
    slug: title.toLowerCase().replaceAll(" ", "-"),
    ...more,
  })
  if (isLive) {
    await post(`${ENTRIES}/${entry.id}/publish`, {
      revision: entry.draft.revision,
    })
  }
  return entry.id as string
}

/** Makes a post, and gives back its id. */
export const makePost = (post: Post, title: string, made: Made = {}) =>
  make(post, "post", title, made)

/** Makes a category of posts, and gives back its id. */
export const makeCategory = (post: Post, title: string, made: Made = {}) =>
  make(post, "post_category", title, made)
