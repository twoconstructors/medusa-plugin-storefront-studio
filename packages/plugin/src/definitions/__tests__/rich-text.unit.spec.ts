import { parseRichText, toRichText } from "../rich-text"

const text = (value: string, marks?: unknown[]) => ({
  type: "text",
  text: value,
  ...(marks && { marks }),
})
const paragraph = (...content: unknown[]) => ({ type: "paragraph", content })
const item = (...content: unknown[]) => ({ type: "listItem", content })
const parse = (...content: unknown[]) =>
  parseRichText(JSON.stringify({ type: "doc", content }))
const refused = { message: expect.any(String) }

describe("parseRichText", () => {
  it("keeps every allowed node and mark", () => {
    const content = [
      { type: "heading", attrs: { level: 2 }, content: [text("Two")] },
      { type: "heading", attrs: { level: 3 }, content: [text("Three")] },
      paragraph(
        text("a", [{ type: "bold" }, { type: "italic" }]),
        { type: "hardBreak" },
        text("b", [{ type: "link", attrs: { href: "/contact" } }])
      ),
      { type: "bulletList", content: [item(paragraph(text("c")))] },
      {
        type: "orderedList",
        content: [
          item(paragraph(text("d")), {
            type: "bulletList",
            content: [item(paragraph(text("e")))],
          }),
        ],
      },
    ]
    expect(parse(...content)).toEqual({
      value: JSON.stringify({ type: "doc", content }),
    })
  })

  it("removes attributes and keys it does not know", () => {
    expect(
      parse({
        type: "paragraph",
        attrs: { textAlign: "center" },
        style: "color: red",
        content: [
          text("a", [
            {
              type: "link",
              attrs: { href: " /a ", target: "_blank", onclick: "x()" },
            },
            { type: "bold", attrs: { class: "x" } },
          ]),
        ],
      })
    ).toEqual({
      value: JSON.stringify({
        type: "doc",
        content: [
          paragraph(
            text("a", [
              { type: "link", attrs: { href: "/a" } },
              { type: "bold" },
            ])
          ),
        ],
      }),
    })
  })

  it.each([
    ["an unknown node", { type: "image", attrs: { src: "x" } }],
    ["a node named after an object's own", { type: "constructor" }],
    ["text outside a paragraph", text("a")],
    ["a block inside a paragraph", paragraph(paragraph(text("a")))],
    ["a heading of level 1", { type: "heading", attrs: { level: 1 } }],
    ["a heading without a level", { type: "heading" }],
    ["a list without items", { type: "bulletList" }],
    ["a list item without a paragraph", { type: "bulletList", content: [item()] }],
    ["a node without a type", { content: [] }],
    ["a node that is no object", null],
    ["content that is no list", { type: "paragraph", content: "a" }],
    ["text that is no text", paragraph({ type: "text", text: 1 })],
    ["an unknown mark", paragraph(text("a", [{ type: "underline" }]))],
    [
      "a mark whose type cannot be turned into a text",
      paragraph(text("a", [{ type: { toString: null } }])),
    ],
    ["a mark without a type", paragraph(text("a", [{}]))],
    ["marks that are no list",paragraph({ ...text("a"), marks: "bold" })],
    ["a link without an address", paragraph(text("a", [{ type: "link" }]))],
    ...["javascript:alert(1)", "//host"].map((href): [string, unknown] => [
      `a link to ${href}`,
      paragraph(text("a", [{ type: "link", attrs: { href } }])),
    ]),
  ])("refuses %s", (_name, node) => {
    expect(parse(node)).toEqual(refused)
  })

  it.each(["<p>Hello</p>", "{", "[]", "null", '{"type":"paragraph"}'])(
    "refuses %j, which is not a document",
    (input) => {
      expect(parseRichText(input)).toEqual(refused)
    }
  )

  it("refuses very deep nesting", () => {
    let node: unknown = paragraph(text("a"))
    for (let depth = 0; depth < 5000; depth++) {
      node = { type: "bulletList", content: [item(paragraph(), node)] }
    }
    expect(
      parseRichText(`{"type":"doc","content":[${stringifyDeep(node)}]}`)
    ).toEqual(refused)
  })

  it("refuses a mark whose type is a very deep list", () => {
    const type = "[".repeat(50_000) + "]".repeat(50_000)
    const input = JSON.stringify({
      type: "doc",
      content: [paragraph(text("a", [{ type: "TYPE" }]))],
    }).replace('"TYPE"', type)
    expect(parseRichText(input)).toEqual(refused)
  })

  it.each([
    ["no text at all", []],
    ["an empty paragraph", [{ type: "paragraph" }]],
    ["an empty text", [paragraph(text(""))]],
    ["only spaces", [paragraph(text(" \u00a0\u200b"), { type: "hardBreak" })]],
    ["an empty list", [{ type: "bulletList", content: [item(paragraph())] }]],
  ])("counts a document with %s as empty", (_name, content) => {
    expect(parse(...content)).toEqual({ value: "" })
  })

  it("counts an empty string as empty", () => {
    expect(parseRichText("")).toEqual({ value: "" })
  })
})

/** `JSON.stringify` is recursive, so build the deep text from the outside in. */
function stringifyDeep(node: unknown): string {
  let open = ""
  let close = ""
  let current = node as { type: string; content: { content: unknown[] }[] }
  while (current.type === "bulletList") {
    open += '{"type":"bulletList","content":[{"type":"listItem","content":['
    open += '{"type":"paragraph"},'
    close += "]}]}"
    current = current.content[0]!.content[1] as typeof current
  }
  return open + JSON.stringify(current) + close
}

describe("toRichText", () => {
  const made = (value: string) => {
    const json = toRichText(value)
    // As a draft stores it, so nothing in it is refused or changed.
    expect(parseRichText(json)).toEqual({ value: json })
    return json === "" ? "" : JSON.parse(json).content
  }

  it("makes a paragraph of each part between empty lines", () => {
    expect(made("One")).toEqual([paragraph(text("One"))])
    expect(made("\n One \r\n\r\nTwo\n \t\n\n\nThree\r\rFour\n")).toEqual([
      paragraph(text("One")),
      paragraph(text("Two")),
      paragraph(text("Three")),
      paragraph(text("Four")),
    ])
  })

  it("keeps the line breaks in a paragraph", () => {
    expect(made("One\r\nTwo\nThree")).toEqual([
      paragraph(
        text("One"),
        { type: "hardBreak" },
        text("Two"),
        { type: "hardBreak" },
        text("Three")
      ),
    ])
  })

  it("is empty for a text without anything to see", () => {
    for (const empty of ["", "  ", "\n\n \n", "\u200b"]) {
      expect(made(empty)).toBe("")
    }
  })

  it("takes markup and JSON as the text that they are", () => {
    for (const plain of ["<b>Hi</b>", '{"type":"doc"}']) {
      expect(made(plain)).toEqual([paragraph(text(plain))])
    }
  })
})
