import { checkDraft, checkForPublish, toStoreFields } from "../content"
import type { Definition } from "../define"
import { blockTypes, contentTypes } from "../registry"

const page = contentTypes.get("page") as Definition
const hero = blockTypes.get("hero") as Definition
const richText = blockTypes.get("rich_text") as Definition

const document = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }],
}

const complete = {
  title: "About us",
  slug: "about-us",
  fields: {
    seo_title: "About",
    seo_description: "",
    seo_image: "",
    hide_from_search: true,
  },
  blocks: [
    {
      id: "hero_1",
      type: "hero",
      locales: null,
      fields: {
        heading: "Hello",
        text: "",
        image: "",
        button_label: "Contact",
        button_link: "/contact",
      },
    },
    {
      type: "rich_text",
      locales: ["fr-FR"],
      fields: { content: JSON.stringify(document) },
    },
  ],
}

/** The path and code of each error, for a page with these blocks. */
const problems = (
  check: typeof checkDraft,
  input: Record<string, unknown>
): string[] =>
  check(page, { ...complete, ...input }).errors.map(
    ({ path, code }) => `${path} ${code}`
  )

describe("definitions", () => {
  it("name a model with the plugin's prefix", () => {
    for (const { model } of [...contentTypes.values(), ...blockTypes.values()]) {
      expect(model).toMatch(/^StorefrontStudio[A-Z]/)
    }
  })
})

describe("checkDraft", () => {
  it("returns complete content unchanged", () => {
    expect(checkDraft(page, complete)).toEqual({ content: complete, errors: [] })
  })

  it("accepts a draft with nothing in it and fills in every field", () => {
    expect(
      checkDraft(page, {
        title: null,
        fields: { seo_title: "  " },
        blocks: [{ type: "hero" }],
      })
    ).toEqual({
      content: {
        title: "",
        slug: "",
        fields: {
          seo_title: "",
          seo_description: "",
          seo_image: "",
          hide_from_search: false,
        },
        blocks: [
          {
            type: "hero",
            locales: null,
            fields: {
              heading: "",
              text: "",
              image: "",
              button_label: "",
              button_link: "",
            },
          },
        ],
      },
      errors: [],
    })
  })

  it("accepts a Hero with half a button", () => {
    const blocks = [{ type: "hero", fields: { button_label: "Contact" } }]
    expect(problems(checkDraft, { blocks })).toEqual([])
  })

  it("refuses every value of a wrong shape, each with its path", () => {
    expect(
      problems(checkDraft, {
        title: 1,
        slug: "About us",
        fields: { seo_title: 1, hide_from_search: "yes", type: "x" },
        blocks: [
          "hero",
          { type: "constructor" },
          { id: 5, type: "hero", heading: "Beside the fields" },
          { id: "a", type: "hero", fields: { button_link: "javascript:x" } },
          { id: "a", type: "rich_text", fields: { content: "<p>Hi</p>" } },
          { id: "b", type: "hero", locales: "fr-FR", fields: [] },
        ],
      })
    ).toEqual([
      "title invalid_type",
      "slug invalid_slug",
      "fields.type unknown_field",
      "fields.seo_title invalid_type",
      "fields.hide_from_search invalid_type",
      "blocks.0 invalid_type",
      "blocks.1.type unknown_block",
      "blocks.2.id invalid_type",
      "blocks.2.heading unknown_field",
      "blocks.a.fields.button_link invalid_link",
      "blocks.a.id duplicate_id",
      "blocks.a.fields.content invalid_rich_text",
      "blocks.b.locales invalid_type",
      "blocks.b.fields invalid_type",
    ])
  })

  it.each([null, "x", []])("refuses content that is %j", (input) => {
    expect(checkDraft(page, input)).toMatchObject({
      content: null,
      errors: [{ path: "", code: "invalid_type" }],
    })
  })
})

describe("checkForPublish", () => {
  it("accepts complete content", () => {
    expect(checkForPublish(page, complete)).toEqual({
      content: complete,
      errors: [],
    })
  })

  it("reports everything that is missing at once", () => {
    expect(
      problems(checkForPublish, {
        title: " ",
        slug: "",
        blocks: [
          { id: "a", type: "hero", fields: { heading: " " } },
          { type: "rich_text" },
          { type: "nope" },
        ],
      })
    ).toEqual([
      "title required",
      "slug required",
      "blocks.a.fields.heading required",
      "blocks.1.fields.content required",
      "blocks.2.type unknown_block",
    ])
  })

  it("counts rich text without visible text as missing", () => {
    const content = JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph" }],
    })
    expect(
      problems(checkForPublish, {
        blocks: [{ type: "rich_text", fields: { content } }],
      })
    ).toEqual(["blocks.0.fields.content required"])
  })

  it.each([
    [{ button_label: "Contact" }, ["button_link incomplete_group"]],
    [{ button_link: "/contact" }, ["button_label incomplete_group"]],
    [
      { button_link: "//host" },
      ["button_link invalid_link", "button_label incomplete_group"],
    ],
    [{}, []],
  ])("needs both or neither part of a button: %j", (button, expected) => {
    expect(
      problems(checkForPublish, {
        blocks: [{ type: "hero", fields: { heading: "Hello", ...button } }],
      })
    ).toEqual(expected.map((problem) => `blocks.0.fields.${problem}`))
  })

  it("names the field in its message", () => {
    expect(
      checkForPublish(page, { ...complete, blocks: [{ type: "hero" }] }).errors
    ).toEqual([
      {
        path: "blocks.0.fields.heading",
        code: "required",
        message: "Heading is required.",
      },
    ])
  })
})

describe("toStoreFields", () => {
  it("returns links as objects and leaves out images and other columns", () => {
    expect(
      toStoreFields(hero, {
        id: "hero_1",
        entry_id: "entry_1",
        heading: "Hello",
        text: "",
        image: "img_1",
        button_label: "Contact",
        button_link: "/contact",
      })
    ).toEqual({
      heading: "Hello",
      text: "",
      button_label: "Contact",
      button_link: { url: "/contact" },
    })
  })

  it("returns rich text as a document", () => {
    expect(
      toStoreFields(richText, { content: JSON.stringify(document) })
    ).toEqual({ content: document })
  })

  it("returns empty values in their empty form", () => {
    expect(toStoreFields(hero, { button_link: "" })).toEqual({
      heading: "",
      text: "",
      button_label: "",
      button_link: null,
    })
    expect(toStoreFields(richText, { content: "" })).toEqual({ content: null })
    expect(toStoreFields(page, { hide_from_search: null })).toEqual({
      seo_title: "",
      seo_description: "",
      hide_from_search: false,
    })
  })

  it("never returns an unsafe link or broken rich text from a live row", () => {
    expect(
      toStoreFields(hero, { button_link: "javascript:alert(1)" })
    ).toMatchObject({ button_link: null })
    expect(toStoreFields(richText, { content: "{broken" })).toEqual({
      content: null,
    })
  })
})
