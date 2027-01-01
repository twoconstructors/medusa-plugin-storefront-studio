import { createContext, useContext } from "react"
import { isRecordKind } from "../../definitions/records"
import type { DefinitionGroup } from "./definitions"

/**
 * A content type with an editor: one of the plugin's own, such as `page`, or one that
 * the store adds.
 */
export type EditedType = string

/** Those of the plugin itself. What describes a record of Medusa is one of them too. */
const OWN_TYPES = ["page", "settings", "menu"]

/**
 * Whether the type has the editor of any type: one that the store adds, or one of the
 * blog. Our texts about it say "entry".
 */
export const isStoreType = (type: string): boolean =>
  !OWN_TYPES.includes(type) && !isRecordKind(type)

/** Around every form of a draft, in the page editor and on the page of the settings. */
export const DRAFT_FORM = ".sfs-draft"

/**
 * Of a drawer over such a form that has fields of the draft itself. The keys for an
 * undo stay the browser's there.
 */
export const DRAFT_DRAWER = ".sfs-draft-drawer"

/** What search engines and shared links get, in every type that has it. */
const FOR_SEARCH = /^(seo_(title|description|image)|hide_from_search)$/

/** Whether a field that the entry itself has is for search engines, and not for visitors. */
export const isForSearch = (name: string): boolean => FOR_SEARCH.test(name)

/** What the editor has open. */
export const EditedTypeContext = createContext<EditedType>("page")

/**
 * For `t`, as its `context`: the texts of the editor are about a page, and those
 * that do not fit another type have one of their own for it. Any other type has
 * those for an "entry".
 */
export const useTextContext = (): string | undefined =>
  textContextOf(useContext(EditedTypeContext))

/**
 * The same outside of it, for what is about an entry of the type. What a collection and
 * a category have is called their content, in the same texts.
 */
export const textContextOf = (type: EditedType): string | undefined => {
  if (type === "page") {
    return undefined
  }
  if (isStoreType(type)) {
    return "entry"
  }
  return isRecordKind(type) && type !== "product" ? "record" : type
}

/**
 * Whether a page or a product can be chosen for the links of a form. Not in our own
 * types' fields, where only an address makes sense, such as that of an Instagram page.
 */
export const useHasTargets = (group: DefinitionGroup): boolean => {
  const type = useContext(EditedTypeContext)
  return group === "block_types" || isStoreType(type)
}
