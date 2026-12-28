import { textStartOf } from "../text-start"

const text = (value: string, ...marks: string[]) => ({
  type: "text",
  text: value,
  ...(marks.length > 0 && { marks: marks.map((type) => ({ type })) }),
})
const paragraph = (...content: object[]) => ({ type: "paragraph", content })
const list = (type: string, ...items: object[][]) => ({
  type,
  content: items.map((content) => ({ type: "listItem", content })),
})
const start = (...content: object[]) =>
  textStartOf(JSON.stringify({ type: "doc", content }))
const plain = (...content: object[]) =>
  start(...content)
    .map(({ text }) => text)
    .join("")

describe("textStartOf", () => {
  it("keeps what is bold, and no other mark", () => {
    expect(
      start(
        paragraph(
          text("A shirt, "),
          text("woven", "bold", "italic"),
          text(" in Riga", "bold"),
          text(" from "),
          text("flax.", "italic")
        )
      )
    ).toEqual([
      { text: "A shirt, ", isBold: false },
      { text: "woven in Riga", isBold: true },
      { text: " from flax.", isBold: false },
    ])
  })

  it("makes one line of paragraphs, headings, lists and line breaks", () => {
    expect(
      plain(
        { type: "heading", attrs: { level: 2 }, content: [text("Care")] },
        paragraph(text("It softens."), { type: "hardBreak" }, text("Slowly.")),
        list(
          "bulletList",
          [paragraph(text("100% linen"))],
          [
            paragraph(text("Buttons (shell)")),
            list("orderedList", [paragraph(text("Sewn on"))]),
          ]
        )
      )
    ).toBe("Care. It softens. Slowly. 100% linen. Buttons (shell). Sewn on")
  })

  it.each(["Soft!", "Soft?", "“Soft.”", "It is:", "柔らかい。", "Soft…"])(
    "adds no full stop after %s",
    (ended) => {
      expect(plain(paragraph(text(ended)), paragraph(text("Next")))).toBe(
        `${ended} Next`
      )
    }
  )

  it("leaves out empty paragraphs and spaces that are not shown", () => {
    expect(
      plain(
        paragraph(),
        paragraph(text("  One  "), text("  two ", "bold")),
        paragraph(text(" \u00a0")),
        paragraph(text("Three"))
      )
    ).toBe("One two. Three")
  })

  it("has nothing for an empty text", () => {
    expect(textStartOf("")).toEqual([])
    expect(start(paragraph())).toEqual([])
  })

  it("ends a long text, and cuts no character in two", () => {
    const pieces = start(
      paragraph(text("a"), text("😀".repeat(2000), "bold")),
      paragraph(text("Never shown"))
    )
    expect(pieces).toEqual([
      { text: "a", isBold: false },
      { text: "😀".repeat(599), isBold: true },
    ])
  })

  it("shows a text that is no document as it is", () => {
    expect(textStartOf("Only text")).toEqual([
      { text: "Only text", isBold: false },
    ])
  })
})
