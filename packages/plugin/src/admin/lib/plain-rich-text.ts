import { isRecord } from "../../definitions/is-record"

/**
 * A rich text without its formatting, to be copied: an empty line between its
 * parts, a mark before each item of a list, and a link's address after its text.
 */
export function plainTextOf(json: string): string {
  if (json.trim() === "") {
    return ""
  }
  try {
    return childrenOf(JSON.parse(json))
      .map((part) => linesOf(part).join("\n"))
      .join("\n\n")
      .trim()
  } catch {
    // The editor makes no such text. As it is, it can still be copied.
    return json
  }
}

const childrenOf = (node: unknown): unknown[] =>
  isRecord(node) && Array.isArray(node.content) ? node.content : []

function linesOf(node: unknown): string[] {
  const type = isRecord(node) ? node.type : undefined
  if (type !== "bulletList" && type !== "orderedList") {
    return inlineTextOf(childrenOf(node)).split("\n")
  }
  return childrenOf(node).flatMap((item, index) => {
    const mark = type === "orderedList" ? `${index + 1}. ` : "- "
    return childrenOf(item)
      .flatMap(linesOf)
      .map((line, row) => (row === 0 ? mark : " ".repeat(mark.length)) + line)
  })
}

function inlineTextOf(parts: unknown[]): string {
  let result = ""
  /** Of the link that `result` ends in. It can have several parts. */
  let link = { href: "", text: "" }
  const endLink = () => {
    if (link.href !== "" && link.text !== link.href) {
      result += ` (${link.href})`
    }
  }
  for (const part of parts) {
    const text =
      isRecord(part) && typeof part.text === "string" ? part.text : "\n"
    const href = addressOf(part)
    if (href !== link.href) {
      endLink()
      link = { href, text: "" }
    }
    link.text += text
    result += text
  }
  endLink()
  return result
}

/** Where a part of a text leads to, or `""`. */
function addressOf(part: unknown): string {
  const marks = isRecord(part) && Array.isArray(part.marks) ? part.marks : []
  const link = marks.find((mark) => isRecord(mark) && mark.type === "link")
  return isRecord(link) && isRecord(link.attrs) ? String(link.attrs.href) : ""
}
