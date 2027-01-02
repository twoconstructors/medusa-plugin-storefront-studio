import type {
  DefinitionDescription,
  FieldDescription,
  FieldKind,
} from "../../../definitions"
import { isDeciding } from "../texts/definitions"

/** Those that are as high as a choice, so that they fit beside one. */
const ONE_LINE: readonly FieldKind[] = [
  "text",
  "link",
  "select",
  "number",
  "date",
]

/**
 * The fields of a form from top to bottom, one or two in a row. Side by side are
 * two that belong together, such as a button's label and its link, a choice
 * with the short field after it, and a text with the day after it. A list is always
 * alone, and so is a field that others depend on.
 */
export function fieldRows({
  fields,
  together,
}: Pick<DefinitionDescription, "fields" | "together">): FieldDescription[][] {
  const isPair = (one: FieldDescription, next: FieldDescription) =>
    (one.kind === "select" && ONE_LINE.includes(next.kind)) ||
    // Such as who wrote a post, and when.
    (one.kind === "text" && next.kind === "date") ||
    // All that an item has, such as the days and the hours of a shop.
    (fields.length === 2 && one.kind === "text" && next.kind === "text") ||
    together.some(
      (names) =>
        names.length === 2 && names[0] === one.name && names[1] === next.name
    )

  const rows: FieldDescription[][] = []
  for (const field of fields) {
    const last = rows.at(-1)
    const before = last?.[0]
    const isAlone = [before, field].some(
      (one) => one && (one.kind === "list" || isDeciding({ fields }, one))
    )
    if (before && last?.length === 1 && !isAlone && isPair(before, field)) {
      last.push(field)
    } else {
      rows.push([field])
    }
  }
  return rows
}
