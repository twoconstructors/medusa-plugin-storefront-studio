import type { FieldKind } from "../../definitions"

/** The kinds of a field that names things of Medusa by their ids. */
export type ReferenceKind = Extract<FieldKind, "products" | "collection">

export const isReference = (kind: FieldKind): kind is ReferenceKind =>
  kind === "products" || kind === "collection"

/**
 * Whether a text looks like an id, by its prefix. Only to tell it from a text that
 * a field of another kind had: a store can give its products ids of another form.
 */
const isIdOf = (prefix: string) => {
  const id = new RegExp(`^${prefix}_\\w+$`)
  return (text: string): boolean => id.test(text)
}
export const isImageId = isIdOf("sfimage")
export const isProductId = isIdOf("prod")
export const isCollectionId = isIdOf("pcol")

/** The same for a link that names what it leads to. */
export const isTargetLink = (text: string): boolean =>
  /^([a-z][a-z0-9_]*:sfentry|product:prod|collection:pcol|category:pcat)_\w+$/.test(text)

/** The ids that such a field has, in their order. */
export const idsIn = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (id): id is string => typeof id === "string" && id !== ""
  )
