import type { Editor, JSONContent, Node } from "@tiptap/react"
import { StarterKit } from "@tiptap/starter-kit"
import { parseLink } from "../../definitions/links"
import { parseRichText } from "../../definitions/rich-text"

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
          case "paragraph":
            return (extension as Node).extend({
              // A pasted table becomes a line of text for each row.
              parseHTML: () => [{ tag: "p" }, { tag: "tr" }],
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
  }),
]

/** Keeps the words of a pasted table's cells apart, which the text has no cells for. */
export const separateCells = (html: string): string =>
  html.replace(/<\/t[dh]>/gi, " $&")

/** A stored text as the editor takes it. */
export const toDocument = (value: string): JSONContent | null =>
  value === "" ? null : JSON.parse(value)

/**
 * The text as the server stores it, so that an answer never differs from what is
 * on the screen. One that the server will refuse is given as it is.
 */
export function toValue(editor: Editor): string {
  const json = JSON.stringify(editor.getJSON())
  const result = parseRichText(json)
  return "value" in result ? result.value : json
}
