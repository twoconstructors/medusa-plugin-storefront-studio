import { checkDraft, checkForPublish } from "../content"
import type { ContentTypeDefinition } from "../define"
import { contentTypes } from "../registry"
import { withoutReplaces } from "../replaces"

const page = contentTypes.get("page") as ContentTypeDefinition

const richText = (text: string, attrs?: object) =>
  JSON.stringify({
    type: "doc",
    content: [
      { type: "paragraph", ...(attrs && { attrs }), content: [{ type: "text", text }] },
    ],
  })

const original = {
  title: "About us",
  slug: "about-us",
  fields: { seo_title: "About" },
}

/** The path and code of each error. */
const problems = (input: Record<string, unknown>, check = checkDraft) =>
  check(page, { ...original, ...input }).errors.map(
    ({ path, code }) => `${path} ${code}`
  )

const contentOf = (input: Record<string, unknown>) => {
  const { content, errors } = checkDraft(page, { ...original, ...input })
  expect(errors).toEqual([])
  return content!
}

describe("translations", () => {
  it("get the current wording as their original when it is left out", () => {
    const content = contentOf({
      translations: {
        "de-DE": {
          title: { value: "Über uns" },
          fields: { seo_title: { value: "Über", original: null } },
        },
      },
      blocks: [
        {
          type: "hero",
          fields: { heading: "Hello" },
          translations: { "de-DE": { heading: { value: "Hallo" } } },
        },
      ],
    })

    expect(content.translations).toEqual({
      "de-DE": {
        is_enabled: true,
        slug: "",
        title: { value: "Über uns", original: "About us" },
        fields: { seo_title: { value: "Über", original: "About" } },
      },
    })
    expect(content.blocks[0]!.translations).toEqual({
      "de-DE": { heading: { value: "Hallo", original: "Hello" } },
    })
  })

  it("keep an original that is out of date", () => {
    const title = { value: "Über uns", original: "About me" }
    const { translations } = contentOf({ translations: { "de-DE": { title } } })
    expect(translations["de-DE"]!.title).toEqual(title)
  })

  it("have the original in the form that it is stored in", () => {
    // The server removes an attribute that it does not know from the original.
    const sent = richText("Hi", { indent: 1 })
    const [block] = contentOf({
      blocks: [
        {
          type: "rich_text",
          fields: { content: sent },
          translations: {
            "de-DE": { content: { value: richText("Hallo"), original: sent } },
          },
        },
      ],
    }).blocks

    expect(block!.translations["de-DE"]!.content!.original).toBe(
      block!.fields.content
    )
  })

  it("are left out when their value is empty", () => {
    const content = contentOf({
      translations: {
        "de-DE": {
          is_enabled: false,
          title: { value: " " },
          fields: { seo_title: { original: "About" }, seo_description: null },
        },
        "fr-FR": null,
      },
    })
    expect(content.translations).toEqual({
      "de-DE": { is_enabled: false, slug: "", fields: {} },
      "fr-FR": { is_enabled: true, slug: "", fields: {} },
    })
  })

  it("keep the text in Medusa that they replace as it is, also when it is broken", () => {
    const content = contentOf({
      translations: {
        "de-DE": {
          // Removes Medusa's text.
          title: { value: "", replaces: " Wir " },
          fields: {
            seo_title: { value: "Über", replaces: "" },
            // Nothing to write and nothing to remove.
            seo_description: { value: "", replaces: "" },
          },
        },
      },
      blocks: [
        {
          type: "rich_text",
          translations: {
            "de-DE": { content: { value: richText("Hi"), replaces: "<p>" } },
          },
        },
      ],
    })

    expect(content.translations["de-DE"]).toMatchObject({
      title: { value: "", original: "About us", replaces: " Wir " },
      fields: { seo_title: { value: "Über", original: "About", replaces: "" } },
    })
    expect(content.translations["de-DE"]!.fields).not.toHaveProperty(
      "seo_description"
    )
    expect(content.blocks[0]!.translations["de-DE"]!.content!.replaces).toBe("<p>")

    // A copy starts without them.
    const { translations, blocks } = withoutReplaces(content)
    expect(translations).toEqual({
      "de-DE": {
        is_enabled: true,
        slug: "",
        fields: { seo_title: { value: "Über", original: "About" } },
      },
    })
    expect(blocks[0]!.translations["de-DE"]!.content).not.toHaveProperty(
      "replaces"
    )
  })

  it("are refused when what they replace is not a text", () => {
    expect(
      problems({
        translations: {
          "de-DE": {
            title: { value: "Über uns", replaces: 1 },
            fields: { seo_title: { value: "Über", replaces: "a\u0000" } },
          },
        },
      })
    ).toEqual([
      "translations.de-DE.title.replaces invalid_type",
      "translations.de-DE.fields.seo_title.replaces invalid_text",
    ])
  })

  it("have codes in Medusa's form", () => {
    const content = contentOf({
      translations: { "DE-de": {}, "zh-hans-cn": {}, LV: {} },
      blocks: [
        {
          type: "hero",
          locales: ["Original", "de-de", "DE-DE"],
          translations: { "de-de": {} },
        },
      ],
    })
    expect(Object.keys(content.translations)).toEqual([
      "de-DE",
      "zh-Hans-CN",
      "lv",
    ])
    expect(content.blocks[0]).toMatchObject({
      locales: ["original", "de-DE"],
      translations: { "de-DE": {} },
    })
  })

  it("are refused for a field that is the same in every language", () => {
    expect(
      problems({
        translations: {
          "de-DE": { fields: { hide_from_search: { value: true }, nope: {} } },
        },
      })
    ).toEqual([
      "translations.de-DE.fields.nope unknown_field",
      "translations.de-DE.fields.hide_from_search not_translatable",
    ])
  })

  it.each([
    ["a draft", checkDraft],
    ["a publish", checkForPublish],
  ])("are refused in %s when they do not pass their field's check", (_name, check) => {
    const [heading, content] = ["Hello", richText("Hi")]
    expect(
      problems(
        {
          translations: {
            "de-DE": {
              is_enabled: "yes",
              slug: "Über uns",
              title: "Über uns",
              fields: { seo_title: { value: 1, note: "x" } },
              seo_title: "Beside the fields",
            },
          },
          blocks: [
            {
              id: "a",
              type: "hero",
              fields: { heading, button_label: "Go", button_link: "/go" },
              translations: {
                "de-DE": {
                  heading: { value: "a\u0000" },
                  button_link: { value: "javascript:x", original: "//host" },
                },
                "fr-FR": [],
              },
            },
            {
              type: "rich_text",
              fields: { content },
              translations: { "de-DE": { content: { value: "<p>Hi</p>" } } },
            },
            {
              id: "c",
              type: "rich_text",
              fields: { content },
              translations: "x",
            },
          ],
        },
        check
      )
    ).toEqual([
      "translations.de-DE.seo_title unknown_field",
      "translations.de-DE.is_enabled invalid_type",
      "translations.de-DE.title invalid_type",
      "translations.de-DE.slug invalid_slug",
      "translations.de-DE.fields.seo_title.note unknown_field",
      "translations.de-DE.fields.seo_title invalid_type",
      "blocks.a.translations.de-DE.heading invalid_text",
      "blocks.a.translations.de-DE.button_link invalid_link",
      // A stored one can be from before its field changed, and nobody sees it.
      ...(check === checkDraft
        ? ["blocks.a.translations.de-DE.button_link.original invalid_link"]
        : []),
      "blocks.a.translations.fr-FR invalid_type",
      "blocks.1.translations.de-DE.content invalid_rich_text",
      "blocks.c.translations invalid_type",
    ])
  })

  it.each([
    "",
    "de_DE",
    "original",
    "constructor",
    "a".repeat(500),
    // Medusa does not normalise more than three parts.
    "zh-Hans-CN-x1",
  ])("are refused for %j, which is no language code", (code) => {
    expect(problems({ translations: { [code]: {} } })).toEqual([
      `translations.${code} invalid_locale`,
    ])
  })

  it("can be in at most 200 languages", () => {
    const languages = (count: number) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, index) => [`de-${index}`, {}])
      )
    expect(problems({ translations: languages(200) })).toEqual([])
    expect(
      problems({
        translations: languages(201),
        blocks: [{ type: "hero", translations: languages(201) }],
      })
    ).toEqual([
      "translations too_many_locales",
      "blocks.0.translations too_many_locales",
    ])
  })

  it("count towards the draft's size with the originals that they get", () => {
    const block = {
      type: "rich_text",
      fields: { content: richText("a".repeat(1024 * 1024)) },
    }
    const translations = (count: number) =>
      Object.fromEntries(
        ["de", "fr", "lv", "it"]
          .slice(0, count)
          .map((locale) => [locale, { content: { value: richText("Hi") } }])
      )
    const draft = (count: number) => ({
      blocks: [{ ...block, translations: translations(count) }],
    })

    // The original and three copies fit in 4.5 MB, and four do not.
    expect(problems(draft(3))).toEqual([])
    expect(problems(draft(4))).toEqual([" too_large"])
    // Checked on a save, so a publish does not check it again.
    expect(problems(draft(4), checkForPublish)).toEqual([])
  })

  it("do not check an original again for an empty value, but one that was sent", () => {
    expect(
      problems({
        translations: {
          "de-DE": { title: { original: 1 }, fields: { seo_title: {} } },
        },
      })
    ).toEqual(["translations.de-DE.title.original invalid_type"])
  })

  it("are refused for a key that JSON takes and an object does not", () => {
    const translations = JSON.parse('{ "__proto__": { "slug": "x" } }')
    expect(problems({ translations })).toEqual([
      "translations.__proto__ invalid_locale",
    ])
  })

  it("are refused twice for one language", () => {
    expect(problems({ translations: { "de-DE": {}, "de-de": {} } })).toEqual([
      "translations.de-DE duplicate_locale",
    ])
  })

  it("need a language code or the original in a block's languages too", () => {
    const locales = ["original", "de_DE", "lv", "a".repeat(500)]
    expect(
      problems({ blocks: [{ id: "a", type: "hero", locales }] })
    ).toEqual([
      "blocks.a.locales invalid_locale",
      "blocks.a.locales invalid_locale",
    ])
  })

  it("are never needed to publish", () => {
    expect(
      problems(
        {
          translations: { "de-DE": {} },
          blocks: [
            {
              type: "hero",
              fields: { heading: "Hi", button_label: "Go", button_link: "/go" },
              // The link falls back to the original.
              translations: { "de-DE": { button_label: { value: "Los" } } },
            },
          ],
        },
        checkForPublish
      )
    ).toEqual([])
  })
})
