import { createContext, useContext } from "react"
import type { DefinitionDescription } from "../../definitions"

/** The content types that the editor can open. */
export type EditedType = "page" | "product"

/**
 * Whether an entry of the type describes a product of Medusa. Its title, address
 * and channels are the product's then, and what it has itself is its content.
 */
export const describesProduct = ({
  type,
}: Pick<DefinitionDescription, "type">): boolean => type === "product"

/** What the editor has open. */
export const EditedTypeContext = createContext<EditedType>("page")

/**
 * For `t`, as its `context`: the texts of the editor are about a page, and those
 * that do not fit a description have another one for it.
 */
export const useTextContext = (): "product" | undefined =>
  useContext(EditedTypeContext) === "product" ? "product" : undefined
