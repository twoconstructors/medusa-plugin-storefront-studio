/// <reference types="jest" />
import type {
  DefinitionDescription,
  DraftItem,
  FieldKind,
} from "../../../../definitions"
import {
  copyOf,
  hasContent,
  itemsOf,
  moved,
  newBlock,
  newItem,
  summaryOf,
  titleOf,
  withKey,
  withoutKeys,
} from "../blocks"
import { itemDefinition } from "../../texts/definitions"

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
    expect(hasContent(newBlock(hero), hero)).toBe(false)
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
    const { key, ...copy } = copyOf(block, hero, block)
    expect(key).not.toBe(block.key)
    expect(copy).toEqual({
      type: "hero",
      locales: ["de-DE"],
      fields: { heading: "Hello" },
      translations: { "de-DE": { heading: { value: "Hallo", original: "Hello" } } },
    })
  })

  it("leaves out what its definition does not allow any more", () => {
    const team = definition("team", { heading: "text", wide: "boolean", people: "list" })
    team.fields[1].translatable = false
    team.fields[2].fields = definition("item", { name: "text" }).fields
    const text = (value: string) => ({ value, original: "Hello" })
    const owner = (own: Record<string, string>) => ({
      fields: { ...own, gone: "Old" },
      translations: { "de-DE": { gone: text("Alt") } },
    })
    const block = withKey({
      type: "team",
      locales: null,
      ...owner({ heading: "Hello", wide: "yes" }),
      translations: {
        "de-DE": { heading: text("Hallo"), wide: text("ja"), gone: text("Alt") },
      },
    })
    const people = [owner({ name: "Ada" })]
    const stored = withKey({ ...block, fields: { ...block.fields, people } })
    expect(withoutKeys(copyOf(stored, team, stored))).toEqual({
      type: "team",
      locales: null,
      fields: {
        heading: "Hello",
        wide: false,
        people: [{ fields: { name: "Ada" }, translations: { "de-DE": {} } }],
      },
      translations: { "de-DE": { heading: text("Hallo") } },
    })
  })

  it("has the value of a new block where the stored one does not fit", () => {
    const grid = definition("grid", {
      source: "select",
      limit: "number",
      picks: "products",
      people: "list",
    })
    grid.fields[0].options = [{ value: "chosen", label: "Chosen" }]
    Object.assign(grid.fields[1], { min: 1, max: 24, default: 8 })
    const stored = withKey({
      ...withoutKeys(newBlock(grid)),
      fields: { source: "newest", limit: 99, picks: "prod_1", people: "Ada" },
    })
    // As the server fills it in, so that the answer to the save is as it was sent.
    expect(copyOf(stored, grid, stored).fields).toEqual({
      source: "chosen",
      limit: 8,
      picks: [],
      people: [],
    })
  })

  it("keeps what was only typed, also when it does not fit", () => {
    const team = definition("team", { link: "link", people: "list" })
    team.fields[1].fields = definition("item", { link: "link" }).fields
    const withLinks = (own: string, ofPerson: string) => ({
      link: own,
      people: [{ fields: { link: ofPerson }, translations: {} }],
    })
    const stored = withKey({
      ...withoutKeys(newBlock(team)),
      fields: withLinks("/old", "Old text"),
    })
    const [person] = itemsOf(stored, "people")
    const typed = {
      ...stored,
      fields: {
        link: "example.com",
        people: [person, { ...person, key: "new", fields: { link: "a.com" } }],
      },
    }
    const copied = (block: typeof stored | undefined) => {
      const { fields } = withoutKeys(copyOf(typed, team, block))
      return [fields.link, ...(fields.people as DraftItem[])]
    }
    expect(copied(stored)).toMatchObject([
      "example.com",
      { fields: { link: "" } },
      { fields: { link: "a.com" } },
    ])
    expect(copied(undefined)).toMatchObject([
      "example.com",
      { fields: { link: "Old text" } },
      { fields: { link: "a.com" } },
    ])
  })

  it("keeps a translation without an original that does not fit", () => {
    const stored = withKey({
      type: "teaser",
      locales: null,
      fields: { link: "/new" },
      translations: {
        "de-DE": { link: { value: "/neu", original: "Read more" } },
      },
    })
    const teaser = definition("teaser", { link: "link" })
    expect(copyOf(stored, teaser, stored).translations).toEqual({
      "de-DE": { link: { value: "/neu", original: "" } },
    })
  })
})

describe("a block with a list", () => {
  const faq = definition("faq", { heading: "text", questions: "list" })
  faq.fields[1].fields = definition("item", {
    image: "image",
    question: "text",
    answer: "textarea",
  }).fields
  const item =(id: string | undefined, replaces?: string) => ({
    ...(id !== undefined && { id }),
    fields: { question: "Why?" },
    translations: {
      "de-DE": {
        question: {
          value: "Warum?",
          original: "Why?",
          ...(replaces !== undefined && { replaces }),
        },
      },
    },
  })

  it("starts with an empty one, which is no content", () => {
    const block = newBlock(faq)
    expect(block.fields).toEqual({ heading: "", questions: [] })
    expect(hasContent(block, faq)).toBe(false)
    const fields = { heading: "", questions: [item("a")] }
    expect(hasContent({ ...block, fields }, faq)).toBe(true)
  })

  it("is known by its first question when it has no text of its own", () => {
    const summary = (heading: string, ...questions: object[]) =>
      summaryOf(faq, {
        fields: {
          heading,
          questions: questions.map((fields) => ({
            fields: fields as Record<string, string>,
            translations: {},
          })),
        },
      })
    const why = { question: "Why?", answer: "So." }
    expect(summary("Help", why)).toBe("Help")
    expect(summary("", { image: "i", question: "", answer: "So." }, why)).toBe(
      "Why?"
    )
    expect(summary("")).toBe("")
  })

  it("has a new item with every field, which is no content", () => {
    const definition = itemDefinition(faq, faq.fields[1])
    const { key, ...item } = newItem(definition)
    expect(item).toEqual({
      fields: { image: "", question: "", answer: "" },
      translations: {},
    })
    expect(newItem(definition).key).not.toBe(key)
    expect(hasContent(item, definition)).toBe(false)
    const answered = { ...item, fields: { ...item.fields, answer: "So." } }
    expect(hasContent(answered, definition)).toBe(true)
    // An answer is no title.
    expect(titleOf(definition, answered)).toBe("")
  })

  it("is copied with its items, but not with their ids", () => {
    const block = withKey({
      ...newBlock(faq),
      id: "sffaq_1",
      fields: { heading: "Help", questions: [item("a", "Wieso?"), item("b")] },
    })
    const copy = copyOf(block, faq, block)
    expect(copy).not.toHaveProperty("id")
    expect(withoutKeys(copy).fields).toEqual({
      heading: "Help",
      questions: [item(undefined), item(undefined)],
    })
    const keys = [block, copy].flatMap((one) => [
      one.key,
      ...itemsOf(one, "questions").map(({ key }) => key),
    ])
    expect(new Set(keys).size).toBe(6)
  })
})

describe("moving", () => {
  const blocks = [newBlock(hero), newBlock(hero), newBlock(hero)]
  const [a, b, c] = blocks

  it("changes places with the block above or below", () => {
    expect(moved(blocks, b.key, -1)).toEqual([b, a, c])
    expect(moved(blocks, b.key, 1)).toEqual([a, c, b])
  })

  it("goes past several, which keep their order", () => {
    expect(moved(blocks, a.key, 2)).toEqual([b, c, a])
    expect(moved(blocks, c.key, -2)).toEqual([c, a, b])
  })

  it("changes nothing at an end, or when it stays", () => {
    expect(moved(blocks, a.key, 3)).toBe(blocks)
    expect(moved(blocks, b.key, 0)).toBe(blocks)
    expect(moved(blocks, a.key, -1)).toBe(blocks)
    expect(moved(blocks, c.key, 1)).toBe(blocks)
    expect(moved(blocks, "gone", 1)).toBe(blocks)
  })
})

describe("whether a block has content", () => {
  const has = (change: object, type?: DefinitionDescription) =>
    hasContent({ ...newBlock(hero), ...change }, type)

  it("counts what the editor does not show, but not spaces", () => {
    expect(has({ fields: { heading: "  " } }, hero)).toBe(false)
    expect(has({ fields: { image: "image_1" } }, hero)).toBe(true)
    expect(has({ fields: { is_wide: true } }, hero)).toBe(true)
    expect(has({ translations: { "de-DE": {} } }, hero)).toBe(false)
    expect(
      has(
        { translations: { "de-DE": { text: { value: "x", original: "" } } } },
        hero
      )
    ).toBe(true)
    expect(has({ fields: { gone: "x" } }, hero)).toBe(true)
    expect(has({ fields: { gone: "x" } })).toBe(true)
  })

  it("counts a choice only when it is another one than in a new block", () => {
    const side = definition("side", { heading: "text", side: "select" })
    side.fields[1].options = [
      { value: "left", label: "Left" },
      { value: "right", label: "Right" },
    ]
    const block = newBlock(side)
    expect(block.fields).toEqual({ heading: "", side: "left" })
    expect(hasContent(block, side)).toBe(false)
    expect(has({ fields: { side: "right" } }, side)).toBe(true)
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
