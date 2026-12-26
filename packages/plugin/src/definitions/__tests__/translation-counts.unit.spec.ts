import { checkDraft, type StoredContent } from "../content"
import type { ContentTypeDefinition } from "../define"
import { describeDefinition } from "../describe"
import { blockTypes, contentTypes } from "../registry"
import { countByLanguage, countTexts, textState } from "../translation-counts"

const page = contentTypes.get("page") as ContentTypeDefinition
const definitions = {
  type: describeDefinition(page),
  blockTypes: [...blockTypes.values()].map(describeDefinition),
}

const richText = (text: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  })

/** The content as a save stores it. */
const contentOf = (input: Record<string, unknown>) => {
  const { content, errors } = checkDraft(page, input)
  expect(errors).toEqual([])
  return content!
}

/** The languages with their total, missing and outdated texts. */
const counted = (input: Record<string, unknown>) =>
  countByLanguage(contentOf(input), definitions).map(
    ({ locale, total, missing, outdated }) => [locale, total, missing, outdated]
  )

describe("a text", () => {
  it("is missing, outdated or ready", () => {
    const original = "About us"
    expect(textState(original, undefined)).toBe("missing")
    expect(textState(original, { value: "Über uns", original })).toBe("ready")
    expect(textState(original, { value: "Über", original: "About" })).toBe(
      "outdated"
    )
    // It only removes a text in Medusa.
    expect(textState(original, { value: "", original, replaces: "Wir" })).toBe(
      "missing"
    )
  })

  it("does not count while its original is empty", () => {
    const translation = { value: "Über uns", original: "About us" }
    expect(textState("", translation)).toBeUndefined()
    expect(textState(" ", undefined)).toBeUndefined()
    expect(textState(undefined, undefined)).toBeUndefined()
  })
})

describe("counting", () => {
  it("has the title and every text that is filled in, but no link or image", () => {
    expect(
      counted({
        title: "About us",
        fields: {
          seo_title: "About",
          seo_description: "Who we are",
          seo_image: "image_1",
          hide_from_search: true,
        },
        blocks: [
          {
            type: "hero",
            fields: {
              heading: "Hello",
              text: "Welcome",
              image: "image_2",
              button_label: "Contact",
              button_link: "/contact",
            },
          },
          { type: "rich_text", fields: { content: richText("Since 1990") } },
        ],
      })
    ).toEqual([[null, 7, 7, 0]])
  })

  it("has nothing to translate in an empty draft", () => {
    expect(counted({ blocks: [{ type: "hero" }] })).toEqual([[null, 0, 0, 0]])
  })

  it("tells what is missing and out of date in each language", () => {
    const title = { value: "Über uns", original: "About us" }
    expect(
      counted({
        title: "About us",
        fields: { seo_title: "About" },
        translations: {
          "de-DE": {
            title,
            fields: { seo_title: { value: "Über", original: "Old" } },
          },
          "fr-FR": { title: { value: "", original: "", replaces: "Nous" } },
        },
        blocks: [
          {
            type: "hero",
            fields: { heading: "Hello", button_link: "/contact" },
            translations: {
              "de-DE": { button_link: { value: "/kontakt" } },
              "et-EE": { heading: { value: "Tere" } },
            },
          },
        ],
      })
    ).toEqual([
      ["de-DE", 3, 1, 1],
      ["et-EE", 3, 2, 0],
      ["fr-FR", 3, 3, 0],
      [null, 3, 3, 0],
    ])
  })

  it("leaves out a translation whose original is empty now", () => {
    expect(
      counted({
        title: "About us",
        translations: {
          "de-DE": {
            title: { value: "Über uns" },
            fields: { seo_title: { value: "Über", original: "About" } },
          },
        },
      })
    ).toEqual([
      ["de-DE", 1, 0, 0],
      [null, 1, 1, 0],
    ])
  })

  it("leaves out a block where it is not shown", () => {
    const block = (heading: string, locales: string[] | null) => ({
      type: "hero",
      fields: { heading },
      locales,
      translations: { "de-DE": { heading: { value: "Hallo" } } },
    })
    expect(
      counted({
        title: "About us",
        blocks: [
          block("For all", null),
          block("Not in French", ["original", "de-DE"]),
          block("Only in Estonian", ["et-EE"]),
          block("Only in the original", ["original"]),
          block("Nowhere", []),
        ],
      })
    ).toEqual([
      ["de-DE", 3, 1, 0],
      ["et-EE", 3, 3, 0],
      [null, 2, 2, 0],
    ])
  })

  it("says whether the page is on in the language", () => {
    const content = contentOf({
      translations: { "de-DE": { is_enabled: false }, "fr-FR": {} },
      blocks: [{ type: "hero", locales: ["et-EE"] }],
    })
    expect(
      countByLanguage(content, definitions).map(({ locale, is_enabled }) => [
        locale,
        is_enabled,
      ])
    ).toEqual([
      ["de-DE", false],
      ["et-EE", true],
      ["fr-FR", true],
      [null, true],
    ])
  })

  it("takes content from before there were translations, and types that are gone", () => {
    const content: StoredContent = {
      title: "About us",
      slug: "",
      fields: { seo_title: "About" },
      blocks: [
        { type: "hero", locales: null, fields: { heading: "Hello" } },
        { type: "gone", locales: null, fields: { heading: "Hello" } },
      ],
    }
    expect(countTexts(content, ["de-DE"], definitions)).toEqual([
      { locale: "de-DE", total: 3, missing: 3, outdated: 0 },
    ])
    expect(
      countTexts(content, [null], { ...definitions, type: undefined })
    ).toMatchObject([{ total: 2 }])
  })

  it("gives at most 200 languages counts of their own, the page's first", () => {
    const content = contentOf({
      title: "About us",
      translations: { "zz-ZZ": { is_enabled: false } },
      blocks: Array.from({ length: 5000 }, (_, index) => ({
        type: "hero",
        fields: { heading: "Hello" },
        locales: [`aa-${index}`],
      })),
    })

    const counts = countByLanguage(content, definitions)

    expect(counts).toHaveLength(201)
    expect(counts.at(-2)).toMatchObject({ locale: "zz-ZZ", is_enabled: false })
    expect(counts.at(-1)).toMatchObject({ locale: null, total: 1, missing: 1 })
    expect(counts[0]).toMatchObject({ locale: "aa-0", total: 2, missing: 2 })
  })
})
