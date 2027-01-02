import { createContext, useContext } from "react"
import { isRecordKind } from "../../../definitions/records"
import type { DefinitionGroup } from "../texts/definitions"

/**
 * A content type with an editor: one of the plugin's own, such as `page`, or one that
 * the store adds.
 */
export type EditedType = string

/** Those of the plugin itself. What describes a record of Medusa is one of them too. */
const OWN_TYPES = ["page", "settings", "menu"]

/** The content types of the blog. */
export const POST = "post"
export const POST_CATEGORY = "post_category"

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

/**
 * Whether the address is under Settings from the start. A post has more to fill in, and
 * its address follows the title.
 */
export const hasAddressInSettings = (type: EditedType): boolean => type === POST

/** What the editor has open. */
export const EditedTypeContext = createContext<EditedType>("page")

/**
 * For `t`, as its `context`: the texts of the editor are about a page, and those
 * that do not fit another type have one of their own for it. Any other type has
 * those for an "entry", which say what the type calls one. What a collection and a
 * category have is called their content, in the same texts. See `useTypeTexts`.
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
