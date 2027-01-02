import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import type { TargetKind } from "../../../definitions/links"
import type { RecordKind } from "../../../definitions/records"
import { ENTRIES, type EntryList } from "./entries"
import { kindKey } from "../link-kinds"
import { rememberTargets } from "./link-targets"
import { remember, type Listed } from "./products"
import { choiceKeys } from "./query-keys"
import { inTime, LISTED, readFrom } from "./request"
import { sdk } from "./sdk"

/** How many are shown at once. A search finds the others. */
const SHOWN = 20

/** With its picture, such as the cover of a post. */
type Choice = Listed & { image?: string | null }
type Choices = { choices: Choice[]; count: number }

/** The pages, or the entries of another type that have addresses. */
async function loadEntries(
  type: string,
  q: string | undefined
): Promise<Choices> {
  const { entries, count } = await readFrom<EntryList>(ENTRIES, {
    q,
    type,
    order: "title",
    limit: SHOWN,
  })
  const choices = entries.map(({ id, draft, image_url }) => ({
    id,
    title: draft.title,
    image: image_url,
  }))
  return { choices, count }
}

/** What a link can lead to beside entries, which Medusa has. */
const LOAD: Record<RecordKind, (q: string | undefined) => Promise<Choices>> = {
  product: async (q) => {
    const { products, count } = await inTime(
      sdk.admin.product.list({
        q,
        fields: "id,title,thumbnail",
        order: "title",
        limit: SHOWN,
      })
    )
    return {
      choices: products.map(({ id, title, thumbnail }) => ({
        id,
        title,
        image: thumbnail,
      })),
      count,
    }
  },
  collection: async (q) => {
    const { collections, count } = await inTime(
      sdk.admin.productCollection.list({
        q,
        fields: "id,title",
        order: "title",
        limit: SHOWN,
      })
    )
    return { choices: collections, count }
  },
  category: async (q) => {
    const { product_categories, count } = await inTime(
      sdk.admin.productCategory.list({
        q,
        fields: "id,name",
        order: "name",
        limit: SHOWN,
      })
    )
    return {
      choices: product_categories.map(({ id, name }) => ({ id, title: name })),
      count,
    }
  },
}

/** How long a pause in typing starts the search, in milliseconds. */
const SEARCH_DELAY = 300

/** What is typed, and what is searched for once the typing pauses. */
export function useSearchText() {
  const [text, setText] = useState("")
  const [search, setSearch] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text), SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [text])
  return { text, search, setText }
}

/** The first of what can be chosen, by name. */
export function useChoices(kind: TargetKind, search: string) {
  const client = useQueryClient()
  const q = search.trim() || undefined
  return useQuery({
    ...LISTED,
    queryKey: choiceKeys.list({ kind, q }),
    queryFn: async () => {
      const answer = await (kind in LOAD
        ? LOAD[kind as RecordKind](q)
        : loadEntries(kind, q))
      if (kind === "collection") {
        remember(client, kind, answer.choices)
      }
      rememberTargets(client, kind, answer.choices)
      return answer
    },
  })
}

/** Where the texts of such a list are. */
export const choiceTexts = (kind: TargetKind) =>
  kind === "collection"
    ? "storefrontStudio.editor.collection"
    : `storefrontStudio.editor.linkTarget.lists.${kindKey(kind)}`
