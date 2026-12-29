import type { EditedItem } from "./blocks"
import type { LinkTargets } from "./link-targets"
import { asShown } from "./as-shown"

/** The names of the fields that an item of a menu has. */
export const LABEL = "label"
export const LINK = "link"

/** What an item has, also while it is changed in its drawer. */
export type NamedItem = {
  label: string
  link: string
  translations: EditedItem["translations"]
}

const textIn = (item: EditedItem, name: string): string => {
  const value = item.fields[name]
  return typeof value === "string" ? value : ""
}

export const namedItem = (item: EditedItem): NamedItem => ({
  label: textIn(item, LABEL),
  link: textIn(item, LINK),
  translations: item.translations,
})

/** Where the item leads to in a language, or without one in the original. */
export const linkIn = ({ link, translations }: NamedItem, locale?: string) =>
  (locale !== undefined && translations[locale]?.[LINK]?.value) || link

/** All links that the item has, in every language. */
export const linksOf = ({ link, translations }: NamedItem): string[] => [
  link,
  ...Object.values(translations).map((texts) => texts[LINK]?.value ?? ""),
]

/**
 * What the item is called there, as the storefront works it out: by its label, or else
 * by what it leads to. `""` when that is not known, or it has no name.
 */
export function nameIn(
  item: NamedItem,
  { find }: Pick<LinkTargets, "find">,
  locale?: string
): string {
  const original = find(item.link)
  const own = asShown(item.label)
  if (locale === undefined) {
    return own || (original?.name ?? "")
  }
  // Where a language has a typed address, the original's target gives the name.
  const target = find(linkIn(item, locale)) ?? original
  return (
    asShown(item.translations[locale]?.[LABEL]?.value ?? "") ||
    own ||
    target?.locales[locale]?.name ||
    target?.name ||
    (original?.name ?? "")
  )
}
