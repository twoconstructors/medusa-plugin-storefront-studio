import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { ENTRIES, QUERY_KEY, type EntryList } from "./entries"
import { sdk } from "./sdk"
import { usePageTitle } from "./use-page-title"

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

/**
 * What to call the categories that a post names. One that does not exist any more is
 * told apart from one whose name is not known. One that was made a moment ago can be
 * missing in what was loaded before, so nothing is said until that is loaded again.
 */
export const useCategoryNames = ({
  data,
  error,
  isFetching,
  refetch,
}: PostCategories) => {
  const { t } = useTranslation()
  const pageTitle = usePageTitle()
  const find = (id: string) => data?.find((one) => one.id === id)
  const isGone = (id: string): boolean =>
    data !== undefined && !isFetching && !error && !find(id)
  return {
    /** Why they could not be loaded. */
    error,
    isFetching,
    refetch,
    isGone,
    textOf: (id: string): string => {
      const category = find(id)
      if (category) {
        return pageTitle(category.title)
      }
      return isGone(id)
        ? t("storefrontStudio.editor.linkTarget.gone.post_category")
        : error
          ? t("storefrontStudio.editor.linkTarget.unnamed.post_category")
          : // It is there in a moment.
            "…"
    },
  }
}
