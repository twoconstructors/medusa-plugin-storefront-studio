import {
  checkDraft,
  checkForPublish,
  toStoreFields,
  toStoreTitle,
} from "../content"
import { define, type Definition } from "../define"
import { describeDefinition } from "../describe"
import { field, storedText } from "../fields"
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
  sales_channel_ids: ["sc_1", "sc_2"],
  fields: {
    seo_title: "About",
    seo_description: "",
    seo_image: "",
    hide_from_search: true,
  },
  translations: {
    "fr-FR": {
      is_enabled: false,
      slug: "a-propos",
      title: { value: "À propos", original: "About us" },
      fields: { seo_title: { value: "Nous", original: "About" } },
    },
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
      translations: {
        "fr-FR": { heading: { value: "Bonjour", original: "Hello" } },
      },
    },
    {
      type: "rich_text",
      locales: ["original", "fr-FR"],
      fields: { content: JSON.stringify(document) },
      translations: {},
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

describe("describeDefinition", () => {
  it("has the description, and the labels that a definition leaves out", () => {
    const quote = define({
      type: "quote",
      label: "Quote",
      description: "A quote with a name",
      model: "StorefrontStudioHero",
      fields: {
        // Not the order of the alphabet, nor of the model.
        text: field.textarea({ required: true }),
        heading: field.text({ label: "Name" }),
        is_large: field.boolean(),
      },
    })

    expect(describeDefinition(quote)).toEqual({
      type: "quote",
      label: "Quote",
      description: "A quote with a name",
      fields: [
        {
          name: "text",
          kind: "textarea",
          label: "Text",
          required: true,
          translatable: true,
        },
        {
          name: "heading",
          kind: "text",
          label: "Name",
          required: false,
          translatable: true,
        },
        {
          name: "is_large",
          kind: "boolean",
          label: "Is large",
          required: false,
          translatable: false,
        },
      ],
      together: [],
    })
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
        sales_channel_ids: null,
        fields: {
          seo_title: "",
          seo_description: "",
          seo_image: "",
          hide_from_search: false,
        },
        translations: {},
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
            translations: {},
          },
        ],
      },
      errors: [],
    })
  })

  it.each([
    [null, null],
    [[], []],
    [["sc_2", "sc_1", "sc_2"], ["sc_2", "sc_1"]],
  ])("takes %j as the sales channels", (sales_channel_ids, expected) => {
    expect(checkDraft(page, { sales_channel_ids })).toMatchObject({
      content: { sales_channel_ids: expected },
      errors: [],
    })
  })

  it.each(["sc_1", {}, false, [1], [""], [null], ["a\u0000"]])(
    "refuses %j as the sales channels",
    (sales_channel_ids) => {
      expect(problems(checkDraft, { sales_channel_ids })).toEqual([
        "sales_channel_ids invalid_type",
      ])
    }
  )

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
      "blocks.2.id invalid_id",
      "blocks.2.heading unknown_field",
      "blocks.a.fields.button_link invalid_link",
      "blocks.a.id duplicate_id",
      "blocks.a.fields.content invalid_rich_text",
      "blocks.b.locales invalid_type",
      "blocks.b.fields invalid_type",
    ])
  })

  it("refuses keys it does not know beside the title", () => {
    expect(problems(checkDraft, { revision: 3, block: [], seo_title: "x" }))
      .toEqual([
        "revision unknown_field",
        "block unknown_field",
        "seo_title unknown_field",
      ])
  })

  it.each([
    ["NUL", "a\u0000"],
    ["half of a surrogate pair", "a\ud800"],
  ])("refuses %s in every text, as PostgreSQL would", (_name, text) => {
    const content = JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    })
    expect(
      problems(checkDraft, {
        title: text,
        slug: text,
        fields: { seo_title: text, seo_image: text, [text]: "x" },
        blocks: [
          { id: text, type: "hero", fields: { button_link: `/${text}` } },
          { id: "b", type: "rich_text", locales: [text], fields: { content } },
        ],
      })
    ).toEqual([
      "title invalid_text",
      "slug invalid_slug",
      `fields.${text} unknown_field`,
      "fields.seo_title invalid_text",
      "fields.seo_image invalid_text",
      "blocks.0.id invalid_id",
      "blocks.0.fields.button_link invalid_link",
      "blocks.b.locales invalid_type",
      "blocks.b.fields.content invalid_rich_text",
    ])
  })

  it("accepts emoji, which are whole surrogate pairs", () => {
    expect(problems(checkDraft, { title: "Hello 👋" })).toEqual([])
  })

  it("limits a block's id and keeps a refused one out of the paths", () => {
    const block = { type: "hero", fields: { nope: 1 } }
    expect(
      problems(checkDraft, {
        blocks: [
          { ...block, id: "a".repeat(100) },
          { ...block, id: "a".repeat(101) },
        ],
      })
    ).toEqual([
      `blocks.${"a".repeat(100)}.fields.nope unknown_field`,
      "blocks.1.id invalid_id",
      "blocks.1.fields.nope unknown_field",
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
        sales_channel_ids: [],
        blocks: [
          { id: "a", type: "hero", fields: { heading: " " } },
          { type: "rich_text" },
          { type: "nope" },
        ],
      })
    ).toEqual([
      "title required",
      "slug required",
      "sales_channel_ids required",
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
    const badMark = JSON.stringify(document).replace(
      '"text":"Hi"',
      '"text":"Hi","marks":[{"type":{"toString":null}}]'
    )
    for (const content of ["{broken", badMark]) {
      expect(toStoreFields(richText, { content })).toEqual({ content: null })
    }
  })

  it("returns a translation, and the original where there is none", () => {
    const row = { heading: "Hello", text: "Welcome", button_link: "/contact" }
    const inGerman = { heading: "Hallo", text: "", button_label: "Kontakt" }

    expect(toStoreFields(hero, row, inGerman)).toEqual({
      heading: "Hallo",
      text: "Welcome",
      // Also of a text that is empty in the original.
      button_label: "Kontakt",
      button_link: { url: "/contact" },
    })
  })

  it("returns the original for a translation that does not pass its check", () => {
    const row = { heading: "Hello", text: "Welcome", button_link: "/contact" }
    const broken = {
      heading: 5,
      text: " ",
      button_link: "javascript:alert(1)",
    }
    expect(toStoreFields(hero, row, broken)).toEqual(toStoreFields(hero, row))

    const content = JSON.stringify(document)
    for (const translation of ["{broken", "<p>Hallo</p>", null]) {
      expect(
        toStoreFields(richText, { content }, { content: translation })
      ).toEqual({ content: document })
    }
    expect(
      toStoreFields(hero, { button_link: "nowhere" }, { button_link: "ftp://a" })
    ).toMatchObject({ button_link: null })
  })

  it("ignores a translation of a field that is the same in every language", () => {
    expect(
      toStoreFields(
        page,
        { hide_from_search: false },
        { hide_from_search: true }
      )
    ).toMatchObject({ hide_from_search: false })
  })
})

describe("storedText", () => {
  it("gives a text as a draft stores it in a field of the kind", () => {
    expect(storedText("text", " Hi ")).toBe(" Hi ")
    expect(storedText("textarea", "  ")).toBe("")
    expect(storedText("link", " /shop ")).toBe("/shop")
    expect(storedText("image", "image_1")).toBe("image_1")
    const stored = JSON.stringify(document)
    expect(storedText("rich_text", stored)).toBe(stored)
  })

  it("gives none for one that does not pass the field's check", () => {
    expect(storedText("link", "shop")).toBeUndefined()
    expect(storedText("rich_text", "Hi")).toBeUndefined()
    expect(storedText("text", "\0")).toBeUndefined()
  })
})

describe("toStoreTitle", () => {
  it("returns the translation, or else the original", () => {
    expect(toStoreTitle("About", "Über uns")).toBe("Über uns")
    for (const missing of [undefined, null, "", "  ", 5]) {
      expect(toStoreTitle("About", missing)).toBe("About")
    }
  })
})
