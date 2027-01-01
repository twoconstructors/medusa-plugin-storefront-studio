import { useQuery } from "@tanstack/react-query"
import { ENTRIES, QUERY_KEY, type EntryList } from "./entries"
import { sdk } from "./sdk"

/** The content types of the blog. */
export const POST = "post"
export const POST_CATEGORY = "post_category"

/** The most that one request gives. */
const AT_ONCE = 100

/** All categories of posts, by name. Without `enabled`, none is loaded. */
export const usePostCategories = ({ enabled = true } = {}) =>
  useQuery({
    // Loaded again with the lists of entries.
    queryKey: [QUERY_KEY, "entries", "all-post-categories"],
    queryFn: async () => {
      const categories: { id: string; title: string }[] = []
      for (;;) {
        const { entries, count } = await sdk.client.fetch<EntryList>(ENTRIES, {
          query: {
            type: POST_CATEGORY,
            order: "title",
            limit: AT_ONCE,
            offset: categories.length,
          },
        })
        categories.push(
          ...entries.map(({ id, draft }) => ({ id, title: draft.title }))
        )
        if (entries.length === 0 || categories.length >= count) {
          return categories
        }
      }
    },
    enabled,
    staleTime: 0,
  })

export type PostCategories = ReturnType<typeof usePostCategories>
