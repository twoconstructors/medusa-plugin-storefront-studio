/// <reference types="jest" />
import type { DefinitionDescription, FieldKind } from "../../../definitions"
import { copyOf, hasContent, moved, newBlock, summaryOf, withKey } from "../blocks"

const definition = (
  type: string,
  fields: Record<string, FieldKind>
): DefinitionDescription => ({
  type,
  label: type,
  description: null,
  fields: Object.entries(fields).map(([name, kind]) => ({
    name,
    kind,
    label: name,
    required: false,
    translatable: true,
  })),
  together: [],
})

const hero = definition("hero", {
  image: "image",
  heading: "text",
  text: "textarea",
  is_wide: "boolean",
})
const richText = definition("rich_text", { content: "rich_text" })

describe("a new block", () => {
  it("has every field, no id and a key of its own", () => {
    const { key, ...block } = newBlock(hero)
    expect(block).toEqual({
      type: "hero",
      locales: null,
      fields: { image: "", heading: "", text: "", is_wide: false },
      translations: {},
    })
    expect(newBlock(hero).key).not.toBe(key)
    expect(hasContent(newBlock(hero))).toBe(false)
  })
})

describe("a copy", () => {
  it("has the translations, but no id and no decisions about Medusa's texts", () => {
    const block = withKey({
      id: "sfhero_1",
      type: "hero",
      locales: ["de-DE"],
      fields: { heading: "Hello" },
      translations: {
        "de-DE": {
          heading: { value: "Hallo", original: "Hello", replaces: "Hi" },
          text: { value: "", original: "", replaces: "Old" },
        },
      },
    })
    const { key, ...copy } = copyOf(block)
    expect(key).not.toBe(block.key)
    expect(copy).toEqual({
      type: "hero",
      locales: ["de-DE"],
      fields: { heading: "Hello" },
      translations: { "de-DE": { heading: { value: "Hallo", original: "Hello" } } },
    })
  })
})

describe("moving", () => {
  const blocks = [newBlock(hero), newBlock(hero), newBlock(hero)]
  const [a, b, c] = blocks

  it("changes places with the block above or below", () => {
    expect(moved(blocks, b.key, -1)).toEqual([b, a, c])
    expect(moved(blocks, b.key, 1)).toEqual([a, c, b])
  })

  it("changes nothing at an end", () => {
    expect(moved(blocks, a.key, -1)).toBe(blocks)
    expect(moved(blocks, c.key, 1)).toBe(blocks)
    expect(moved(blocks, "gone", 1)).toBe(blocks)
  })
})

describe("whether a block has content", () => {
  const block = (change: object) => ({ ...newBlock(hero), ...change })

  it("counts what the editor does not show, but not spaces", () => {
    expect(hasContent(block({ fields: { heading: "  " } }))).toBe(false)
    expect(hasContent(block({ fields: { image: "image_1" } }))).toBe(true)
    expect(hasContent(block({ fields: { is_wide: true } }))).toBe(true)
    expect(hasContent(block({ translations: { "de-DE": {} } }))).toBe(false)
    expect(
      hasContent(
        block({
          translations: { "de-DE": { text: { value: "x", original: "" } } },
        })
      )
    ).toBe(true)
  })
})

describe("the summary", () => {
  const of = (fields: Record<string, string>) =>
    summaryOf(hero, { ...newBlock(hero), fields })

  it("is the first text that is filled in, on one line", () => {
    expect(of({ image: "image_1", heading: "Hello", text: "There" })).toBe("Hello")
    expect(of({ heading: " ", text: "One\ntwo" })).toBe("One two")
    expect(of({})).toBe("")
    expect(of({ heading: "a".repeat(101) })).toBe(`${"a".repeat(100)}…`)
  })

  it("is the first text of a rich text", () => {
    const summary = (content: string) =>
      summaryOf(richText, { ...newBlock(richText), fields: { content } })
    const text = (text: string) => ({ type: "text", text })
    expect(
      summary(
        JSON.stringify({
          type: "doc",
          content: [
            { type: "paragraph" },
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [text("Since"), { type: "hardBreak" }, text("1990")],
                    },
                    { type: "paragraph", content: [text("Second")] },
                  ],
                },
              ],
            },
          ],
        })
      )
    ).toBe("Since 1990")
    expect(summary("")).toBe("")
    expect(summary("{")).toBe("")
  })

  it("is empty for a block that the plugin does not know", () => {
    expect(summaryOf(undefined, newBlock(hero))).toBe("")
  })
})
