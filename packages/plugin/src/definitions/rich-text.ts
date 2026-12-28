import { isRecord } from "./is-record"
import { parseLink } from "./links"
import { isStorableText } from "./storable-text"

export type RichTextMark =
  | { type: "bold" }
  | { type: "italic" }
  | { type: "link"; attrs: { href: string } }

export type RichTextNode = {
  type: string
  attrs?: { level: number }
  content?: RichTextNode[]
  marks?: RichTextMark[]
  text?: string
}

export type RichTextDocument = { type: "doc"; content: RichTextNode[] }

const BLOCKS = ["paragraph", "heading", "bulletList", "orderedList"]
const INLINE = ["text", "hardBreak"]

/** The nodes each node may hold. A node that is not listed is refused. */
const CHILDREN = new Map<string, string[]>([
  ["doc", BLOCKS],
  ["paragraph", INLINE],
  ["heading", INLINE],
  ["bulletList", ["listItem"]],
  ["orderedList", ["listItem"]],
  ["listItem", BLOCKS],
])

/** Far deeper than anyone nests lists; keeps the recursion bounded. */
const MAX_DEPTH = 100

/** Spaces and characters that take no room on the page. */
const INVISIBLE = /[\s\u00ad\u200b-\u200f\u2060]/g

class RichTextError extends Error {}

/**
 * Checks Tiptap's JSON, given as text, and returns it as it is stored: known
 * nodes, marks and attributes only, and `""` when it has no visible text.
 */
export function parseRichText(
  input: string
): { value: string } | { message: string } {
  if (input.trim() === "") {
    return { value: "" }
  }
  try {
    const json: unknown = JSON.parse(input)
    if (!isRecord(json) || json.type !== "doc") {
      throw new RichTextError('Rich text must be a document of type "doc".')
    }
    const content = cleanChildren(json, "doc", 0)
    return {
      value: content.some(hasVisibleText)
        ? JSON.stringify({ type: "doc", content })
        : "",
    }
  } catch (error) {
    if (error instanceof RichTextError) {
      return { message: error.message }
    }
    if (error instanceof SyntaxError) {
      return { message: "Rich text must be valid JSON." }
    }
    throw error
  }
}

/**
 * A plain text in the form that a rich text is stored: a paragraph for each part
 * between empty lines, with the line breaks in it. `""` when there is nothing to
 * see in it.
 */
export function toRichText(text: string): string {
  const content = text
    .replace(/\r\n?/g, "\n")
    .split(/\n[^\S\n]*\n/)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part): RichTextNode => ({
      type: "paragraph",
      content: part
        .split("\n")
        .flatMap((line, index): RichTextNode[] => [
          ...(index > 0 ? [{ type: "hardBreak" }] : []),
          ...(line === "" ? [] : [{ type: "text", text: line }]),
        ]),
    }))
  return content.some(hasVisibleText)
    ? JSON.stringify({ type: "doc", content })
    : ""
}

function cleanChildren(
  parent: Record<string, unknown>,
  parentType: string,
  depth: number
): RichTextNode[] {
  const content = parent.content ?? []
  if (!Array.isArray(content)) {
    throw new RichTextError(`The content of "${parentType}" must be a list.`)
  }
  if (depth > MAX_DEPTH) {
    throw new RichTextError("Rich text is nested too deeply.")
  }
  return content
    .map((node) => cleanNode(node, parentType, depth + 1))
    .filter((node) => node.text !== "")
}

function cleanNode(
  node: unknown,
  parentType: string,
  depth: number
): RichTextNode {
  const type = isRecord(node) ? node.type : undefined
  if (!isRecord(node) || typeof type !== "string") {
    throw new RichTextError("Every part of rich text must have a type.")
  }
  if (!CHILDREN.get(parentType)?.includes(type)) {
    throw new RichTextError(`"${type}" is not allowed in "${parentType}".`)
  }

  if (type === "text") {
    if (typeof node.text !== "string") {
      throw new RichTextError('A "text" part must have a text.')
    }
    if (!isStorableText(node.text)) {
      throw new RichTextError("Rich text has characters that cannot be saved.")
    }
    return { type, text: node.text, ...cleanMarks(node.marks) }
  }
  if (type === "hardBreak") {
    return { type, ...cleanMarks(node.marks) }
  }

  const content = cleanChildren(node, type, depth)
  if (type === "heading") {
    const level = isRecord(node.attrs) ? node.attrs.level : undefined
    if (level !== 2 && level !== 3) {
      throw new RichTextError("A heading must be of level 2 or 3.")
    }
    return { type, attrs: { level }, content }
  }
  // The editor cannot open a list without items, or an item that does not
  // start with a paragraph.
  if (type.endsWith("List") && content.length === 0) {
    throw new RichTextError("A list must have at least one item.")
  }
  if (type === "listItem" && content[0]?.type !== "paragraph") {
    throw new RichTextError("A list item must start with a paragraph.")
  }
  return { type, content }
}

function cleanMarks(marks: unknown): { marks?: RichTextMark[] } {
  if (marks === undefined || marks === null) {
    return {}
  }
  if (!Array.isArray(marks)) {
    throw new RichTextError("Marks must be a list.")
  }
  const cleaned = marks.map(cleanMark)
  return cleaned.length > 0 ? { marks: cleaned } : {}
}

function cleanMark(mark: unknown): RichTextMark {
  const type = isRecord(mark) ? mark.type : undefined
  if (type === "bold" || type === "italic") {
    return { type }
  }
  if (!isRecord(mark) || typeof type !== "string") {
    throw new RichTextError("Every mark must have a type.")
  }
  if (type !== "link") {
    throw new RichTextError(`The mark "${type}" is not allowed.`)
  }
  const address = isRecord(mark.attrs) ? mark.attrs.href : undefined
  const href = typeof address === "string" ? parseLink(address) : null
  if (href === null) {
    throw new RichTextError(
      "A link in rich text must start with https://, http://, a single /, mailto: or tel:."
    )
  }
  return { type, attrs: { href } }
}

function hasVisibleText(node: RichTextNode): boolean {
  return node.text !== undefined
    ? node.text.replace(INVISIBLE, "") !== ""
    : (node.content ?? []).some(hasVisibleText)
}
