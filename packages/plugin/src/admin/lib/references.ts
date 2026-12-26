import type { FieldKind } from "../../definitions"

/** The kinds of a field that names things of Medusa by their ids. */
export type ReferenceKind = Extract<FieldKind, "products" | "collection">

export const isReference = (kind: FieldKind): kind is ReferenceKind =>
  kind === "products" || kind === "collection"

/** The ids that such a field has, in their order. */
export const idsIn = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (id): id is string => typeof id === "string" && id !== ""
  )
