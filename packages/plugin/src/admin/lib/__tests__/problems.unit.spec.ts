/// <reference types="jest" />
import type { ContentError, DefinitionDescription } from "../../../definitions"
import { withKey } from "../blocks"
import {
  blockFieldPath,
  translationPath,
  type EditedContent,
} from "../draft-parts"
import { editsOf, type MedusaEdit } from "../medusa-edits"
import { errorsByPath, problemsOf } from "../problems"

const define = (
  type: string,
  names: string[],
  together: string[][] = []
): DefinitionDescription => ({
  type,
  label: type,
  description: null,
  fields: names.map((name) => ({
    name,
    kind: name === "image" ? "image" : "text",
    label: name,
    required: false,
    translatable: true,
  })),
  together,
})

const PAGE = define("page", ["seo_title"])
const HERO = define(
  "hero",
  ["heading", "image", "label", "link"],
  [["label", "link"]]
)

const hero = (id: string, fields = {}) =>
  withKey({
    id,
    type: "hero",
    locales: null,
    fields: { heading: "", image: "", label: "", link: "", ...fields },
    translations: {},
  })

const [first, second] = [hero("a"), hero("b", { label: "Contact" })]
const CONTENT: EditedContent = {
  title: "",
  slug: "about",
  sales_channel_ids: [],
  fields: { seo_title: "" },
  translations: {},
  blocks: [first, second],
}

const at = (
  path: string,
  code: ContentError["code"] = "required"
): ContentError => ({ path, code, message: "" })

/** The languages of the store. */
const LOCALES = ["de-DE"]

/** The problems of a refused publish, after `change`. */
const left = (
  errors: ContentError[],
  change: Partial<EditedContent> = {},
  medusaEdits?: MedusaEdit[]
) => {
  const content = { ...CONTENT, ...change }
  return problemsOf(
    { content, unpublished: { errors, content: CONTENT } },
    PAGE,
    [HERO],
    LOCALES,
    medusaEdits && editsOf(medusaEdits, content, PAGE, [HERO], LOCALES)
  )
}
const paths = (...args: Parameters<typeof left>) =>
  left(...args).map(({ place }) => place?.path)

describe("problemsOf", () => {
  it("lists them in the form's order, and then what is not in the form", () => {
    const errors = [
      at("translations.fr-FR.slug", "slug_in_use"),
      at("fields.seo_title"),
      at("sales_channel_ids"),
      at("blocks.b.fields.heading"),
      at("blocks.a.fields.image"),
      at("blocks.a.fields.heading"),
      at("title"),
    ]
    expect(paths(errors)).toEqual([
      "title",
      blockFieldPath(first.key, "heading"),
      blockFieldPath(first.key, "image"),
      blockFieldPath(second.key, "heading"),
      "sales_channel_ids",
      "fields.seo_title",
      undefined,
    ])
    expect(
      problemsOf(
        { content: CONTENT, unpublished: undefined },
        PAGE,
        [HERO],
        LOCALES,
        []
      )
    ).toEqual([])
  })

  it("keeps a text that was edited in Medusa until that is settled", () => {
    const path = "translations.de-DE.title"
    const errors = [at(path, "changed_in_medusa")]
    const edit = { path, locale: "de-DE", published: "Alt", medusa: "Neu" }
    const german = (value: string, replaces?: string) => ({
      translations: {
        "de-DE": {
          is_enabled: true,
          slug: "",
          title: { value, original: "", ...(replaces && { replaces }) },
          fields: {},
        },
      },
    })
    expect(paths(errors, {}, [edit])).toEqual([path])
    expect(paths(errors, german("Ganz neu"), [edit])).toEqual([path])
    expect(paths(errors, german("Neu"), [edit])).toEqual([])
    expect(paths(errors, german("Alt", "Neu"), [edit])).toEqual([])
    // It was changed back in Medusa.
    expect(paths(errors, {}, [])).toEqual([])
    // Not known: any other text counts, as for every other problem.
    expect(paths(errors, german("Ganz neu"))).toEqual([])
  })

  it("has a place for every text that was edited in Medusa", () => {
    const edits = [
      ["blocks.b.translations.de-DE.image", "de-DE"],
      ["translations.fr-FR.title", "fr-FR"],
    ].map(([path, locale]) => ({ path, locale, published: "", medusa: "X" }))
    const errors = [
      ...edits.map(({ path }) => at(path, "changed_in_medusa")),
      at("translations.fr-FR.slug", "slug_in_use"),
    ]
    const problems = left(errors, {}, edits)
    expect(problems.map(({ place }) => place?.path)).toEqual([
      translationPath(blockFieldPath(second.key, "image"), "de-DE"),
      "translations.fr-FR.title",
      undefined,
    ])
    expect(problems[0].place?.block).toBe(second)
    expect(left(errors, { blocks: [first] }, edits)).toHaveLength(2)
  })

  it("says what is known of a place that is not in the form", () => {
    const [title, field, inBlock, whole, all] = left([
      at("translations.fr-FR.title", "changed_in_medusa"),
      at("translations.fr-FR.fields.seo_title"),
      at("blocks.b.translations.fr-FR.heading"),
      at("blocks.a.type"),
      at(""),
    ]).map(({ hidden }) => hidden)
    expect(title).toMatchObject({ name: "title", locale: "fr-FR" })
    expect(title?.block).toBeUndefined()
    expect(field).toMatchObject({
      field: { name: "seo_title" },
      definition: PAGE,
      locale: "fr-FR",
    })
    expect(inBlock).toMatchObject({
      block: second,
      field: { name: "heading" },
      definition: HERO,
      locale: "fr-FR",
    })
    expect(whole).toMatchObject({ block: first })
    expect(whole?.locale).toBeUndefined()
    expect(all).toBeDefined()
  })

  it("tells of a list and what is in it, which are not in the form", () => {
    const FAQ: DefinitionDescription = {
      ...define("faq", ["heading"]),
      fields: [
        ...define("faq", ["heading"]).fields,
        {
          name: "questions",
          kind: "list",
          label: "Questions",
          required: true,
          translatable: false,
          fields: define("item", ["question"]).fields,
        },
      ],
    }
    const faq = withKey({
      id: "f",
      type: "faq",
      locales: null,
      fields: { heading: "", questions: [] },
      translations: {},
    })
    const content = { ...CONTENT, blocks: [faq] }
    const errors = [
      at("blocks.f.fields.questions"),
      at("blocks.f.fields.questions.q.fields.question"),
      // Not one that a place could settle.
      at("blocks.f.fields.questions.q.translations.de-DE.question", "changed_in_medusa"),
    ]
    const problemsIn = (now: EditedContent) =>
      problemsOf(
        { content: now, unpublished: { errors, content } },
        PAGE,
        [FAQ],
        LOCALES,
        []
      )
    const problems = problemsIn(content)
    expect(problems.map(({ error }) => error)).toEqual(errors)
    for (const { place, hidden } of problems) {
      expect(place).toBeUndefined()
      expect(hidden).toMatchObject({ block: faq, field: { name: "questions" } })
    }
    expect(problems.map(({ hidden }) => hidden?.locale)).toEqual([
      undefined,
      undefined,
      "de-DE",
    ])
    expect(problemsIn({ ...content, blocks: [] })).toEqual([])
  })

  it("has a place for a translation, after all of the original", () => {
    const errors = [
      at("translations.de-DE.slug", "slug_in_use"),
      at("blocks.b.translations.de-DE.heading", "changed_in_medusa"),
      at("translations.de-DE.title", "changed_in_medusa"),
      at("fields.seo_title"),
    ]
    const heading = translationPath(
      blockFieldPath(second.key, "heading"),
      "de-DE"
    )
    const problems = left(errors)
    expect(problems.map(({ place }) => place?.path)).toEqual([
      "fields.seo_title",
      "translations.de-DE.title",
      "translations.de-DE.slug",
      heading,
    ])
    expect(problems[3].place).toMatchObject({ block: second, locale: "de-DE" })

    const typed = { value: "Hallo", original: "" }
    const translated = {
      ...second,
      translations: { "de-DE": { heading: typed } },
    }
    expect(paths(errors, { blocks: [first, translated] })).toEqual([
      "fields.seo_title",
      "translations.de-DE.title",
      "translations.de-DE.slug",
    ])
  })

  it("loses that of a language's address when the page moves there", () => {
    const errors = [at("translations.de-DE.slug", "slug_in_use")]
    const german = (slug: string) => ({
      translations: { "de-DE": { is_enabled: true, slug, fields: {} } },
    })
    expect(paths(errors, german("ueber"))).toEqual([])
    // It had none of its own, so the original's was in use there.
    expect(paths(errors, { slug: "us" })).toEqual([])
    expect(paths(errors, german("about"))).toHaveLength(1)
    expect(paths(errors, { ...german("about"), slug: "us" })).toHaveLength(1)
  })

  it("loses one when its value is changed, and only that one", () => {
    const errors = [at("title"), at("sales_channel_ids"), at("fields.seo_title")]
    expect(paths(errors, { title: "A" })).toEqual([
      "sales_channel_ids",
      "fields.seo_title",
    ])
    expect(
      paths(errors, { sales_channel_ids: null, fields: { seo_title: "A" } })
    ).toEqual(["title"])
  })

  it("loses those of a block with the block, also the hidden ones", () => {
    const errors = [
      at("blocks.a.fields.heading"),
      at("blocks.a.translations.fr-FR.heading"),
      at("blocks.b.fields.heading"),
    ]
    expect(left(errors, { blocks: [second] })).toHaveLength(1)
    const filled = { ...first, fields: { ...first.fields, heading: "Hi" } }
    const [, hidden] = left(errors, { blocks: [second, filled] })
    // Its name comes from what it has now.
    expect(hidden.hidden?.block).toBe(filled)
  })

  it("needs one half of a pair only while there is the other", () => {
    const errors = [at("blocks.b.fields.link", "incomplete_group")]
    const withLabel = (label: string) => ({
      blocks: [{ ...second, fields: { ...second.fields, label } }],
    })
    expect(left(errors, withLabel("Call us"))).toHaveLength(1)
    expect(left(errors, withLabel(""))).toHaveLength(0)
  })

  it("does not repeat one with the same code at the same place", () => {
    const errors = [
      at("sales_channel_ids", "unknown_channel"),
      at("sales_channel_ids", "unknown_channel"),
      at("sales_channel_ids", "entry_in_use"),
    ]
    const problems = left(errors)
    expect(problems.map(({ error }) => error.code)).toEqual([
      "unknown_channel",
      "entry_in_use",
    ])
    expect(errorsByPath(problems)).toEqual({ sales_channel_ids: errors[0] })
  })
})
