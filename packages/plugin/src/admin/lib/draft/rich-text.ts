import type { Editor, JSONContent, Mark, Node } from "@tiptap/react"
import { StarterKit } from "@tiptap/starter-kit"
import { parseLink } from "../../../definitions/links"
import { parseRichText } from "../../../definitions/rich-text"
import { documentIn } from "./plain-rich-text"

const isLink = (address: string) => parseLink(address) !== null

/**
 * What a text can have: only what the server accepts, so that all the rest is
 * dropped as soon as it is pasted.
 */
export const richTextExtensions = [
  StarterKit.extend({
    addExtensions() {
      return (this.parent?.() ?? []).map((extension) => {
        switch (extension.name) {
          case "orderedList":
            return (extension as Node).extend({
              // The number that a list starts with is not stored, so it must not
              // be shown. Typing "3. " below a list of two still goes on with it.
              addAttributes: () => ({
                start: { default: 1, rendered: false, parseHTML: () => 1 },
              }),
            })
          case "link":
            return (extension as Mark).extend({
              // Of a pasted link, only the address is kept. The others stay as
              // Tiptap has them for every link, such as `rel`.
              addAttributes() {
                return Object.fromEntries(
                  Object.entries<object>(this.parent?.() ?? {}).map(
                    ([name, attribute]) => [
                      name,
                      name === "href"
                        ? attribute
                        : { ...attribute, parseHTML: () => null },
                    ]
                  )
                )
              },
            })
          default:
            return extension
        }
      })
    },
  }).configure({
    heading: { levels: [2, 3] },
    link: {
      isAllowedUri: isLink,
      // A pasted address is a link only when it is complete: "example.com" is not.
      shouldAutoLink: isLink,
      autolink: false,
      openOnClick: false,
    },
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    underline: false,
    // It would change a text that is only looked at.
    trailingNode: false,
    // The page has one list of changes to undo, with those of every field.
    undoRedo: false,
  }),
]

/** What can break a line inside a cell. */
const IN_CELLS =
  "address, blockquote, br, dd, div, dl, dt, h1, h2, h3, h4, h5, h6, hr, li, ol, p, pre, ul"

/**
 * Makes one line of text of each row of a pasted table, whatever its cells have
 * inside. A table around another one is there for the layout, so what is beside
 * the inner one stays as it is.
 */
export function withoutTables(html: string): string {
  if (!/<(table|t[rdh])\b/i.test(html)) {
    return html
  }
  // Nothing in a template is loaded or run.
  const template = document.createElement("template")
  template.innerHTML = html
  const { content } = template

  for (const row of content.querySelectorAll("tr")) {
    if (row.querySelector("tr")) {
      continue
    }
    for (const part of row.querySelectorAll(`td, th, ${IN_CELLS}`)) {
      const words = renamed(part, "span")
      words.before(" ")
      words.after(" ")
    }
    renamed(row, "p")
  }
  for (const part of content.querySelectorAll(
    "table, caption, thead, tbody, tfoot, tr, td, th"
  )) {
    renamed(part, "div")
  }
  return template.innerHTML
}

/** Puts another element in its place, with its style, which can make it bold. */
function renamed(element: Element, tag: "div" | "p" | "span"): HTMLElement {
  const other = document.createElement(tag)
  other.setAttribute("style", element.getAttribute("style") ?? "")
  other.append(...element.childNodes)
  element.replaceWith(other)
  return other
}

/** A stored text as the editor takes it. One that it cannot take is no text. */
export const toDocument = (value: string): JSONContent | null =>
  documentIn(value) ?? null

/**
 * The text as the server stores it, so that an answer never differs from what is
 * on the screen. One that the server will refuse is given as it is.
 */
export function toValue(editor: Editor): string {
  const json = JSON.stringify(editor.getJSON())
  const result = parseRichText(json)
  return "value" in result ? result.value : json
}
