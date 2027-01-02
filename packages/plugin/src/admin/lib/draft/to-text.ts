/** A value of a field as a text. `""` for none, and for what is no text, such as an item. */
export const toText = (value: unknown): string => {
  switch (typeof value) {
    case "string":
      return value
    case "number":
    case "boolean":
      return String(value)
    default:
      return Array.isArray(value) ? value.map(toText).join() : ""
  }
}
