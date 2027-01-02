import { isRecord } from "../../../definitions/is-record"
import { childrenOf, documentIn } from "./plain-rich-text"

/** A part of a text, which is bold or not. */
export type TextPiece = { text: string; isBold: boolean }

/** More characters than the lines that are shown have room for. */
const LENGTH = 600

/** What ends a sentence, also with a quotation mark or a bracket after it. */
const ENDED = /[\p{Sentence_Terminal}:;,…][\p{Pe}\p{Pf}"']*$/u

/**
 * The start of a rich text, to be shown in a few lines. Its paragraphs, headings and
 * items of lists follow each other as sentences, and only what is bold stays so.
 */
export function textStartOf(json: string): TextPiece[] {
  const document = documentIn(json)
  // A text that is no document is one of a field that was of another kind before.
  const parts = document
    ? textBlocksIn(document).map((nodes) => nodes.map(pieceOf))
    : [[{ text: json, isBold: false }]]

  const start: TextPiece[] = []
  for (const part of parts.map(withoutSpaces)) {
    if (textOf(start).length >= LENGTH) {
      break
    }
    if (start.length > 0 && part.length > 0) {
      const text = ENDED.test(textOf(start)) ? " " : ". "
      start.push({ text, isBold: false })
    }
    start.push(...part)
  }
  return cut(joined(start))
}

const textOf = (pieces: TextPiece[]) => pieces.map(({ text }) => text).join("")

/** The content of each paragraph and heading, in order, also of those in lists. */
const textBlocksIn = (node: unknown): unknown[][] =>
  childrenOf(node).flatMap((child) =>
    isRecord(child) && (child.type === "paragraph" || child.type === "heading")
      ? [childrenOf(child)]
      : textBlocksIn(child)
  )

const pieceOf = (node: unknown): TextPiece => ({
  // A line break is the only other node in a paragraph.
  text: isRecord(node) && typeof node.text === "string" ? node.text : " ",
  isBold:
    isRecord(node) &&
    Array.isArray(node.marks) &&
    node.marks.some((mark) => isRecord(mark) && mark.type === "bold"),
})

/** With one space where several follow each other, and with none at both ends. */
function withoutSpaces(pieces: TextPiece[]): TextPiece[] {
  let isAfterSpace = true
  const kept = pieces.flatMap(({ text, isBold }) => {
    const single = text.replace(/\s+/g, " ")
    const shown = isAfterSpace ? single.trimStart() : single
    if (shown === "") {
      return []
    }
    isAfterSpace = shown.endsWith(" ")
    return [{ text: shown, isBold }]
  })
  const last = kept.pop()
  const end = last?.text.trimEnd()
  return last && end ? [...kept, { ...last, text: end }] : kept
}

/** With those that look the same as one. */
const joined = (pieces: TextPiece[]): TextPiece[] =>
  pieces.reduce<TextPiece[]>((all, { text, isBold }) => {
    const last = all.at(-1)
    if (last?.isBold === isBold) {
      last.text += text
    } else {
      all.push({ text, isBold })
    }
    return all
  }, [])

function cut(pieces: TextPiece[]): TextPiece[] {
  let left = LENGTH
  return pieces.flatMap(({ text, isBold }) => {
    // By characters, so that none is cut in two.
    const shown = Array.from(text).slice(0, left)
    left -= shown.length
    return shown.length === 0 ? [] : [{ text: shown.join(""), isBold }]
  })
}
