import { parseTarget } from "../../../definitions/links"
import type { EditedItem } from "../draft/blocks"
import type { LinkTargets } from "../api/link-targets"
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

/** All links that the item has, in every language. */
export const linksOf = ({ link, translations }: NamedItem): string[] => [
  link,
  ...Object.values(translations).map((texts) => texts[LINK]?.value ?? ""),
]

type Names = Pick<LinkTargets, "find">

/** For whom an item is looked at. */
export type Visitors = {
  /** The code of their language. Missing for the original. */
  locale?: string
  /** The id of their sales channel. Without one, no channel is a limit. */
  channel?: string
}

/** Where it can lead: with the link of the language, or else with that of the original. */
const candidates = ({ link, translations }: NamedItem, locale?: string) =>
  [
    locale === undefined ? "" : (translations[locale]?.[LINK]?.value ?? ""),
    link,
  ].filter((link) => link.trim() !== "")

/** Whether they get there. What is not known, such as for a role, is no reason to doubt. */
function isReachable(
  link: string,
  { find }: Names,
  { locale, channel }: Visitors
): boolean {
  const target = find(link)
  if (!target || target.status === "not_allowed") {
    return true
  }
  const { status, locales, sales_channel_ids } = target
  return (
    status === "available" &&
    (locale === undefined || locales[locale]?.is_enabled !== false) &&
    (channel === undefined ||
      sales_channel_ids === null ||
      sales_channel_ids.includes(channel))
  )
}

/** Where the item leads to, or would if it could be reached. `""` for a heading. */
export function linkIn(
  item: NamedItem,
  names: Names,
  visitors: Visitors = {}
): string {
  const links = candidates(item, visitors.locale)
  return (
    links.find((link) => isReachable(link, names, visitors)) ??
    links.at(-1) ??
    ""
  )
}

const labelIn = ({ label, translations }: NamedItem, locale?: string) =>
  (locale !== undefined &&
    asShown(translations[locale]?.[LABEL]?.value ?? "")) ||
  asShown(label)

/**
 * What the item is called there, as the storefront works it out: by its label, or else
 * by what it leads to. A typed address has no name, and then the original's target gives
 * it. `""` when that is not known, or it has no name.
 */
export function nameIn(
  item: NamedItem,
  names: Names,
  visitors: Visitors = {}
): string {
  const { locale } = visitors
  const links = candidates(item, locale)
  const target =
    links
      .filter((link) => isReachable(link, names, visitors))
      .map((link) => names.find(link))
      .find(Boolean) ?? names.find(item.link)
  return (
    labelIn(item, locale) ||
    (locale !== undefined && target?.locales[locale]?.name) ||
    (target?.name ?? "")
  )
}

/**
 * The link because of which they do not get the item: none that it has can be reached,
 * or none that could give it a name. `undefined` when they get it.
 */
export function hiddenBy(
  item: NamedItem,
  names: Names,
  visitors: Visitors
): string | undefined {
  const links = candidates(item, visitors.locale)
  const reachable = links.filter((link) => isReachable(link, names, visitors))
  const isShown =
    reachable.length > 0 &&
    (labelIn(item, visitors.locale) !== "" ||
      reachable.some((link) => parseTarget(link) !== undefined))
  return isShown
    ? undefined
    : links.filter((link) => !reachable.includes(link)).at(-1)
}
