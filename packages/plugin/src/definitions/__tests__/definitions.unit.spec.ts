import {
  checkDraft,
  checkForPublish,
  storeImageIds,
  toStoreFields,
  toStoreText,
} from "../content"
import {
  define,
  type ContentTypeDefinition,
  type Definition,
} from "../define"
import { describeDefinition } from "../describe"
import { field, storedText } from "../fields"
import { blockTypes, contentTypes } from "../registry"

const page = contentTypes.get("page") as ContentTypeDefinition
const product = contentTypes.get("product") as ContentTypeDefinition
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
        align: field.select({
          options: [
            { value: "start", label: "At the start" },
            { value: "end", label: "At the end" },
          ],
        }),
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
        {
          name: "align",
          kind: "select",
          label: "Align",
          required: true,
          translatable: false,
          options: [
            { value: "start", label: "At the start" },
            { value: "end", label: "At the end" },
          ],
        },
      ],
      together: [],
    })
  })
})

describe("checkDraft", () => {
  it("returns complete content unchanged", () => {
    expect(checkDraft(page, complete)).toEqual({
      content: complete,
      errors: [],
      warnings: [],
    })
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
      warnings: [],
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

  it.each([
    ["right", "right"],
    [undefined, "left"],
    [null, "left"],
  ])("takes %j as the side of an image", (image_side, expected) => {
    const blocks = [{ type: "image_with_text", fields: { image_side } }]
    expect(checkDraft(page, { blocks })).toMatchObject({
      content: { blocks: [{ fields: { image_side: expected } }] },
      errors: [],
    })
  })

  it.each(["", "top", "Left", " left", "toString", true, ["left"]])(
    "refuses %j as the side of an image, and names the options",
    (image_side) => {
      const blocks = [{ type: "image_with_text", fields: { image_side } }]
      expect(checkDraft(page, { blocks }).errors).toEqual([
        {
          path: "blocks.0.fields.image_side",
          code: "invalid_option",
          message: "This must be one of: left, right.",
        },
      ])
    }
  )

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
      warnings: [],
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

  it("reports each missing part of a button that is required once", () => {
    const missing = (fields: object) =>
      problems(checkForPublish, {
        blocks: [{ type: "call_to_action", fields: { heading: "Hi", ...fields } }],
      })
    expect(missing({ button_label: "Contact" })).toEqual([
      "blocks.0.fields.button_link required",
    ])
    expect(missing({ button_link: "/contact" })).toEqual([
      "blocks.0.fields.button_label required",
    ])
    expect(missing({})).toEqual([
      "blocks.0.fields.button_label required",
      "blocks.0.fields.button_link required",
    ])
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

describe("a type that describes a product", () => {
  const description = JSON.stringify(document)
  const own = { fields: { description } }
  const listed = (errors: { path: string; code: string }[]) =>
    errors.map(({ path, code }) => `${path} ${code}`)

  it("can be published without a title, an address and channels", () => {
    const { content, errors } = checkForPublish(product, {
      title: "",
      slug: "",
      sales_channel_ids: null,
      ...own,
      translations: {
        "fr-FR": {
          is_enabled: false,
          slug: "",
          fields: { description: { value: description } },
        },
      },
    })

    expect(errors).toEqual([])
    expect(content).toEqual({
      title: "",
      slug: "",
      sales_channel_ids: null,
      ...own,
      translations: {
        "fr-FR": {
          is_enabled: false,
          slug: "",
          fields: { description: { value: description, original: description } },
        },
      },
      blocks: [],
    })
  })

  it("needs a description to be published, but not in a draft", () => {
    expect(checkDraft(product, {}).errors).toEqual([])
    expect(listed(checkForPublish(product, {}).errors)).toEqual([
      "fields.description required",
    ])
  })

  it("refuses a title, an address and channels in every language", () => {
    const input = {
      title: "Shirt",
      slug: "shirt",
      sales_channel_ids: ["sc_1"],
      ...own,
      translations: {
        "fr-FR": { slug: "chemise", title: { value: "Chemise" } },
        // Not stored for any other type either, so there is nothing to refuse.
        "de-DE": { title: { value: "" } },
        // Would overwrite a text that nobody can have edited.
        "it-IT": { title: { value: "", replaces: "Camicia" } },
      },
    }

    for (const check of [checkDraft, checkForPublish]) {
      expect(listed(check(product, input).errors)).toEqual([
        "title belongs_to_product",
        "slug belongs_to_product",
        "sales_channel_ids belongs_to_product",
        "translations.fr-FR.title belongs_to_product",
        "translations.fr-FR.slug belongs_to_product",
        "translations.it-IT.title belongs_to_product",
      ])
    }
    expect(
      listed(checkDraft(product, { ...own, sales_channel_ids: [] }).errors)
    ).toEqual(["sales_channel_ids belongs_to_product"])
  })
})

describe("a date", () => {
  const date = field.date()

  it.each(["2027-01-31", "2028-02-29", "1000-01-01", "9999-12-31", ""])(
    "takes %j",
    (day) => {
      expect(date.parse(` ${day}`)).toEqual({ value: day })
    }
  )

  it.each([
    "2027-02-29",
    "2027-06-31",
    "2027-13-01",
    "2027-00-10",
    "0999-12-31",
    "12027-01-01",
    "2027-1-31",
    "31.01.2027",
    "2027-01-31T10:00:00Z",
    "tomorrow",
  ])("refuses %j", (day) => {
    expect(date.parse(day)).toEqual({
      problem: expect.objectContaining({ code: "invalid_date" }),
    })
  })

  it("is a text for a storefront, or null", () => {
    const sources = { images: new Map(), targets: new Map() }
    expect(date.toStore("2027-01-31", sources)).toBe("2027-01-31")
    expect(date.toStore("", sources)).toBeNull()
    expect(date.parse(20270131)).toEqual({
      problem: expect.objectContaining({ code: "invalid_type" }),
    })
  })
})

describe("toStoreFields", () => {
  const imageOf = (name: string) => ({
    url: `https://files.example.com/${name}.png`,
    alt: name,
    width: 300,
    height: 200,
  })
  const linen = imageOf("linen")
  const wool = imageOf("wool")
  const images = new Map([
    ["img_1", linen],
    ["img_2", wool],
  ])
  const storeFields = (
    definition: Definition,
    row: Record<string, unknown>,
    translations?: Record<string, unknown>
  ) =>
    toStoreFields(definition, row, { images, targets }, translations)

  const targets = new Map([
    ["page:sfentry_1", { url: "/kontakt", name: "Kontakt" }],
  ])

  it("returns where the target of a link is now", () => {
    const { button_link } = toStoreFields(
      hero,
      { button_link: "page:sfentry_1" },
      { images, targets }
    )
    expect(button_link).toEqual({ url: "/kontakt" })
  })

  it("has no link, or that of the original, to what nobody can reach", () => {
    const linkOf = (original: string, translation: string) =>
      toStoreFields(
        hero,
        { button_link: original },
        { images, targets },
        { button_link: translation }
      ).button_link
    expect(linkOf("page:gone", "")).toBeNull()
    expect(linkOf("page:sfentry_1", "product:gone")).toEqual({
      url: "/kontakt",
    })
    expect(linkOf("page:gone", "/de")).toEqual({ url: "/de" })
  })

  it("returns links and images as objects and leaves out other columns", () => {
    expect(
      storeFields(hero, {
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
      image: linen,
      button_label: "Contact",
      button_link: { url: "/contact" },
    })
  })

  it("returns rich text as a document", () => {
    expect(
      storeFields(richText, { content: JSON.stringify(document) })
    ).toEqual({ content: document })
  })

  it("returns empty values in their empty form", () => {
    expect(storeFields(hero, { button_link: "" })).toEqual({
      heading: "",
      text: "",
      image: null,
      button_label: "",
      button_link: null,
    })
    expect(storeFields(richText, { content: "" })).toEqual({ content: null })
    expect(storeFields(page, { hide_from_search: null })).toEqual({
      seo_title: "",
      seo_description: "",
      seo_image: null,
      hide_from_search: false,
    })
  })

  it("never returns an unsafe link or broken rich text from a live row", () => {
    expect(
      storeFields(hero, { button_link: "javascript:alert(1)" })
    ).toMatchObject({ button_link: null })
    const badMark = JSON.stringify(document).replace(
      '"text":"Hi"',
      '"text":"Hi","marks":[{"type":{"toString":null}}]'
    )
    for (const content of ["{broken", badMark]) {
      expect(storeFields(richText, { content })).toEqual({ content: null })
    }
  })

  it("returns the first option for one that is not there any more", () => {
    const imageWithText = blockTypes.get("image_with_text") as Definition
    for (const [image_side, expected] of [
      ["right", "right"],
      ["middle", "left"],
      [undefined, "left"],
    ]) {
      expect(
        // It is the same in every language.
        storeFields(imageWithText, { image_side }, { image_side: "right" })
      ).toMatchObject({ image_side: expected })
    }
  })

  it("returns a translation, and the original where there is none", () => {
    const row = { heading: "Hello", text: "Welcome", button_link: "/contact" }
    const inGerman = { heading: "Hallo", text: "", button_label: "Kontakt" }

    expect(storeFields(hero, row, inGerman)).toEqual({
      heading: "Hallo",
      text: "Welcome",
      image: null,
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
    expect(storeFields(hero, row, broken)).toEqual(storeFields(hero, row))

    const content = JSON.stringify(document)
    for (const translation of ["{broken", "<p>Hallo</p>", null]) {
      expect(
        storeFields(richText, { content }, { content: translation })
      ).toEqual({ content: document })
    }
    expect(
      storeFields(hero, { button_link: "nowhere" }, { button_link: "ftp://a" })
    ).toMatchObject({ button_link: null })
  })

  it("ignores a translation of a field that is the same in every language", () => {
    expect(
      storeFields(
        page,
        { hide_from_search: false },
        { hide_from_search: true }
      )
    ).toMatchObject({ hide_from_search: false })
  })

  it("returns an image that exists, and never an id", () => {
    for (const [original, translation, expected] of [
      ["img_1", "img_2", wool],
      ["img_1", undefined, linen],
      ["img_1", "gone", linen],
      ["img_1", "\0", linen],
      ["", "img_2", wool],
      ["gone", "img_2", wool],
      ["gone", "gone too", null],
      ["gone", undefined, null],
      ["", undefined, null],
    ] as const) {
      const row = { image: original }
      const texts = { image: translation }
      expect({ row, texts, ...storeFields(hero, row, texts) }).toMatchObject({
        row,
        texts,
        image: expected,
      })
    }
  })
})

describe("storeImageIds", () => {
  it("has the image of a translation and of its original", () => {
    const row = { heading: "img_0", image: "img_1" }

    expect(storeImageIds(hero, row)).toEqual(["img_1"])
    expect(storeImageIds(hero, row, { image: "img_2" })).toEqual([
      "img_2",
      "img_1",
    ])
    // Neither can be the id of an image.
    expect(storeImageIds(hero, { image: "" }, { image: "\0" })).toEqual([])
    expect(storeImageIds(richText, { content: "img_1" })).toEqual([])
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
    // Its options are not known here, and it is never translated.
    expect(storedText("select", "left")).toBeUndefined()
  })
})

describe("toStoreText", () => {
  it("returns the translation, or else the original", () => {
    expect(toStoreText("About", "Über uns")).toBe("Über uns")
    for (const missing of [undefined, null, "", "  ", 5]) {
      expect(toStoreText("About", missing)).toBe("About")
    }
  })
})
