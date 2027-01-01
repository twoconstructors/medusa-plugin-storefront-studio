import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { suggestSlug } from "../../definitions/slug"
import { POST_CATEGORY } from "./edited-type"
import { ENTRIES, QUERY_KEY, type EntryList } from "./entries"
import { sdk } from "./sdk"
import { isRefusal } from "./use-error-text"
import { usePageTitle } from "./use-page-title"

/** The most that one request gives. */
const AT_ONCE = 100

export type PostCategory = {
  id: string
  title: string
  isLive: boolean
  /** How many drafts of posts are in it. */
  postCount: number
}

/** All categories of posts, by name. Without `enabled`, none is loaded. */
export const usePostCategories = ({ enabled = true } = {}) =>
  useQuery({
    // Loaded again with the lists of entries.
    queryKey: [QUERY_KEY, "entries", "all-post-categories"],
    queryFn: async () => {
      const categories: PostCategory[] = []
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
          ...entries.map(({ id, draft, status, post_count }) => ({
            id,
            title: draft.title,
            isLive: status !== "draft",
            postCount: post_count ?? 0,
          }))
        )
        if (entries.length === 0 || categories.length >= count) {
          return categories
        }
      }
    },
    enabled,
    staleTime: 0,
  })

/**
 * Makes a draft of a category, and gives back its id once it is listed, or `undefined`
 * when it could not be made. One with this name that exists already is taken instead,
 * which is also the one whose answer was lost the last time.
 */
export const useCreateCategory = () => {
  const { refetch } = usePostCategories()
  const [isCreating, setCreating] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const find = async (title: string) => {
    const list = await refetch()
    if (list.error) {
      throw list.error
    }
    const name = title.toLowerCase()
    return list.data?.find((one) => one.title.toLowerCase() === name)?.id
  }
  const send = async (title: string) => {
    try {
      const { entry } = await sdk.client.fetch<{ entry: { id: string } }>(
        ENTRIES,
        {
          method: "POST",
          body: { type: POST_CATEGORY, title, slug: suggestSlug(title) },
        }
      )
      // The category has its name from there. Without it, it says so by itself.
      await refetch()
      return entry.id
    } catch (error) {
      const id = isRefusal(error)
        ? undefined
        : await find(title).catch(() => undefined)
      if (id === undefined) {
        throw error
      }
      return id
    }
  }
  return {
    isCreating,
    error,
    create: async (title: string): Promise<string | undefined> => {
      setCreating(true)
      setError(null)
      try {
        return (await find(title)) ?? (await send(title))
      } catch (error) {
        setError(error)
        return undefined
      } finally {
        setCreating(false)
      }
    },
  }
}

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
