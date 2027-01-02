import { renderToStaticMarkup } from "react-dom/server"
import { RichText } from "../rich-text.js"
import type { RichTextMark, RichTextNode } from "../types.js"

const text = (value: string, ...marks: RichTextMark[]): RichTextNode => ({
  type: "text",
  text: value,
  ...(marks.length > 0 && { marks }),
})
const paragraph = (...content: RichTextNode[]) => ({
  type: "paragraph",
  content,
})
const heading = (level: number, value: string) => ({
  type: "heading",
  attrs: { level },
  content: [text(value)],
})
const item = (...content: RichTextNode[]) => ({ type: "listItem", content })
const link = (href: string): RichTextMark => ({ type: "link", attrs: { href } })
const bold: RichTextMark = { type: "bold" }
const italic: RichTextMark = { type: "italic" }

const render = (...content: RichTextNode[]) =>
  renderToStaticMarkup(<RichText content={{ type: "doc", content }} />)

describe("RichText", () => {
  it.each([
    ["a paragraph", paragraph(text("a")), "<p>a</p>"],
    ["an empty paragraph", { type: "paragraph" }, "<p></p>"],
    ["a heading of level 2", heading(2, "a"), "<h2>a</h2>"],
    ["a heading of level 3", heading(3, "a"), "<h3>a</h3>"],
    [
      "a line break",
      paragraph(text("a"), { type: "hardBreak" }, text("b")),
      "<p>a<br/>b</p>",
    ],
    [
      "lists in each other",
      {
        type: "bulletList",
        content: [
          item(paragraph(text("a")), {
            type: "orderedList",
            content: [item(paragraph(text("b"))), item(paragraph(text("c")))],
          }),
        ],
      },
      "<ul><li><p>a</p><ol><li><p>b</p></li><li><p>c</p></li></ol></li></ul>",
    ],
    ["bold", paragraph(text("a", bold)), "<p><strong>a</strong></p>"],
    ["italic", paragraph(text("a", italic)), "<p><em>a</em></p>"],
    [
      "a link with both marks",
      paragraph(text("a", link("/b"), italic, bold)),
      '<p><a href="/b"><strong><em>a</em></strong></a></p>',
    ],
  ])("renders %s", (_, node, html) => {
    expect(render(node)).toBe(html)
  })

  it("renders one link for texts in a row with the same address", () => {
    expect(
      render(
        paragraph(
          text("a ", link("/x")),
          text("b", link("/x"), bold),
          text("c", link("/y")),
          text("d")
        )
      )
    ).toBe('<p><a href="/x">a <strong>b</strong></a><a href="/y">c</a>d</p>')
  })

  it("renders nothing for an empty rich text", () => {
    expect(renderToStaticMarkup(<RichText content={null} />)).toBe("")
  })

  it("leaves out a node that it does not know", () => {
    expect(
      render(
        { type: "script", content: [text("a")] },
        { type: "listItem", content: [paragraph(text("b"))] },
        paragraph(text("c"), { type: "image", text: "d" }),
        { type: "bulletList", content: [paragraph(text("e"))] }
      )
    ).toBe("<p>c</p><ul></ul>")
  })

  it("shows the text of a mark that it does not know", () => {
    const mark = { type: "highlight" } as unknown as RichTextMark
    expect(render(paragraph(text("a", mark, bold)))).toBe(
      "<p><strong>a</strong></p>"
    )
  })

  it.each([
    ["no attributes", { type: "link" }],
    ["no address", { type: "link", attrs: {} }],
    ["an address that is no text", { type: "link", attrs: { href: 1 } }],
  ])("shows the text of a link with %s", (_, mark) => {
    expect(render(paragraph(text("a", mark as unknown as RichTextMark)))).toBe(
      "<p>a</p>"
    )
  })

  it("never renders the HTML in a text", () => {
    expect(render(paragraph(text("<b>a</b>")))).toBe(
      "<p>&lt;b&gt;a&lt;/b&gt;</p>"
    )
  })

  it.each([
    "https://example.com/a?b#c",
    "HTTP://example.com",
    "/",
    "/a",
    "mailto:a@example.com",
    "tel:+3711234567",
  ])("links to %s", (href) => {
    expect(render(paragraph(text("a", link(href))))).toBe(
      `<p><a href="${href}">a</a></p>`
    )
  })

  it.each([
    "javascript:alert(1)",
    " javascript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,a",
    "//example.com",
    "/\\example.com",
    "/\t/example.com",
    "https:///example.com",
    "a",
    "",
  ])("shows only the text of a link to %j", (href) => {
    expect(render(paragraph(text("a", link(href))))).toBe("<p>a</p>")
  })

  it("gives a link the address that the storefront wants", () => {
    const list = {
      type: "bulletList",
      content: [
        item(paragraph(text("a", link("/b")), text("c", link("javascript:d")))),
      ],
    }
    const rendered = renderToStaticMarkup(
      <RichText
        content={{ type: "doc", content: [list] }}
        linkTo={(url) => `/lv${url}`}
      />
    )
    expect(rendered).toBe('<ul><li><p><a href="/lv/b">a</a>c</p></li></ul>')
  })
})
