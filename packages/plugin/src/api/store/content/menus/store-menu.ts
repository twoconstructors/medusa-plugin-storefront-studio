import type { MedusaStoreRequest } from "@medusajs/framework/http"
import {
  listNamed,
  storeLinks,
  toStoreFields,
  usableLinks,
} from "../../../../definitions"
import type { LiveEntry } from "../../../../modules/storefront-studio/domain/live"
import {
  liveTextsOf,
  type StoreLanguages,
} from "../../../utils/store-languages"
import { targetsOf } from "../../../utils/link-targets"
import { contentTypeOf, ownFields } from "../entries/store-entry"

export type StoreMenuItem = {
  id: string
  label: string
  /** `null` for a heading. */
  link: { url: string } | null
  children: StoreMenuItem[]
}

export type StoreMenu = {
  id: string
  /** The place that it is for. */
  role: string
  /** The language of the answer. `null` for the original. */
  locale: string | null
  published_at: string
  items: StoreMenuItem[]
}

/**
 * A menu as a storefront shows it. An item whose link leads nowhere now is left
 * out, with everything below it. One without a label has the name of what it leads
 * to.
 */
export async function toStoreMenu(
  scope: MedusaStoreRequest["scope"],
  entry: LiveEntry,
  role: string,
  languages: StoreLanguages,
  channelIds: string[]
): Promise<StoreMenu> {
  const { id, type, locale, published_at } = entry
  const definition = listNamed(contentTypeOf(type), "items")
  const rows = ownFields(entry).lists.items ?? []
  const texts = await liveTextsOf(scope, [entry])
  const textsOf = (row: (typeof rows)[number]) => texts.get(String(row.id)) ?? {}
  const targets = await targetsOf(
    scope,
    definition
      ? rows.flatMap((row) => storeLinks(definition, row, textsOf(row)))
      : [],
    channelIds,
    languages.locale,
    locale
  )

  const items: StoreMenuItem[] = []
  /** The item that was shown last at each depth, and all above it. */
  let open: StoreMenuItem[] = []
  /** The depth of an item that is left out, until the next one beside it. */
  let hiddenAt = Infinity
  for (const row of definition ? rows : []) {
    const depth = Number(row.depth)
    if (depth > hiddenAt) {
      continue
    }
    hiddenAt = Infinity
    const { label, link } = toStoreFields(
      definition!,
      row,
      { images: new Map(), targets },
      textsOf(row)
    ) as Pick<StoreMenuItem, "label" | "link">
    // Where a translation has a typed link, the original's target gives the name.
    const links = usableLinks(definition!, row, textsOf(row))
    const name = links
      .map((link) => targets.get(link)?.name)
      .find((name) => name !== undefined)
    const item: StoreMenuItem = {
      id: String(row.id),
      label: label || (name ?? ""),
      link,
      children: [],
    }
    if ((link === null && links.length > 0) || item.label === "") {
      hiddenAt = depth
      continue
    }
    open = [...open.slice(0, depth), item]
    ;(open.at(-2)?.children ?? items).push(item)
  }
  return { id, role, locale, published_at, items }
}
