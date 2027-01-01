import { createContext, useContext } from "react"
import type { RecordKind } from "../../definitions/records"

/** The content types that have an editor. Those of the settings and of a menu are pages of their own. */
export type EditedType = "page" | RecordKind | "settings" | "menu"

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
 * that do not fit another type have one of their own for it.
 */
export const useTextContext = () =>
  textContextOf(useContext(EditedTypeContext))

/** What a collection and a category have is called their content, in the same texts. */
export const textContextOf = (
  type: EditedType
): "product" | "record" | "settings" | "menu" | undefined =>
  type === "page"
    ? undefined
    : type === "collection" || type === "category"
      ? "record"
      : type
