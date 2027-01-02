/// <reference types="jest" />
import type { ContentError, DefinitionDescription } from "../../../../definitions"
import {
  itemsOf,
  newItem,
  withItems,
  withKey,
  type EditedBlock,
} from "../blocks"
import { itemDefinition } from "../../texts/definitions"
import {
  blockFieldPath,
  itemFieldPath,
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

  describe("in a list", () => {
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
          item_label: "Question",
          fields: define("item", ["question", "answer"]).fields,
        },
      ],
    }
    const faqWith = (...ids: string[]) =>
      withKey({
        id: "f",
        type: "faq",
        locales: null,
        fields: {
          heading: "",
          questions: ids.map((id) => ({
            id,
            fields: { question: "", answer: "" },
            translations: {},
          })),
        },
        translations: {},
      })
    const problemsIn = (
      refused: EditedBlock,
      errors: ContentError[],
      now: EditedBlock[],
      medusaEdits: MedusaEdit[] | null = []
    ) => {
      const content = { ...CONTENT, blocks: now }
      return problemsOf(
        {
          content,
          unpublished: { errors, content: { ...CONTENT, blocks: [refused] } },
        },
        PAGE,
        [FAQ],
        LOCALES,
        medusaEdits
          ? editsOf(medusaEdits, content, PAGE, [FAQ], LOCALES)
          : undefined
      )
    }

    it("has a place for a list without items, until it has one", () => {
      const faq = faqWith()
      const errors = [at("blocks.f.fields.questions")]
      const path = blockFieldPath(faq.key, "questions")
      expect(problemsIn(faq, errors, [faq])).toEqual([
        {
          error: errors[0],
          place: { path, block: faq, definition: FAQ, field: FAQ.fields[1] },
        },
      ])
      const filled = withItems(faq, "questions", [
        newItem(itemDefinition(FAQ, FAQ.fields[1])),
      ])
      expect(problemsIn(faq, errors, [filled])).toEqual([])
    })

    it("has a place for each field of an item, as long as there is the item", () => {
      const faq = faqWith("q", "r")
      const [first, second] = itemsOf(faq, "questions")
      const errors = [
        at("blocks.f.fields.questions.r.fields.question"),
        at("blocks.f.fields.questions.q.fields.answer"),
        at("blocks.f.fields.questions.q.fields.question"),
      ]
      const list = blockFieldPath(faq.key, "questions")
      const problems = problemsIn(faq, errors, [faq])
      expect(problems.map(({ place }) => place?.path)).toEqual([
        itemFieldPath(list, first.key, "question"),
        itemFieldPath(list, first.key, "answer"),
        itemFieldPath(list, second.key, "question"),
      ])
      expect(problems[1].place).toMatchObject({
        block: faq,
        item: first,
        definition: { label: "Question" },
        field: { name: "answer" },
      })

      // Moved, one text typed, and the other item removed.
      const typed = { ...first, fields: { question: "Why?", answer: "" } }
      const moved = withItems(faq, "questions", [second, typed])
      expect(
        problemsIn(faq, errors, [moved]).map(({ place }) => place?.item)
      ).toEqual([typed, second])
      const without = withItems(faq, "questions", [second])
      expect(problemsIn(faq, errors, [without])).toHaveLength(1)
      expect(problemsIn(faq, errors, [])).toEqual([])
    })

    it("has a place for a translation in an item, until that is gone", () => {
      const faq = faqWith("q")
      const [item] = itemsOf(faq, "questions")
      const edits = ["de-DE", "fr-FR"].map((locale) => ({
        path: `blocks.f.fields.questions.q.translations.${locale}.question`,
        locale,
        published: "",
        medusa: "Warum?",
      }))
      const errors = edits.map(({ path }) => at(path, "changed_in_medusa"))
      const own = itemFieldPath(
        blockFieldPath(faq.key, "questions"),
        item.key,
        "question"
      )
      const problems = problemsIn(faq, errors, [faq], edits)
      // Also in a language that the store does not have.
      expect(problems.map(({ place }) => place?.path)).toEqual([
        translationPath(own, "de-DE"),
        translationPath(own, "fr-FR"),
      ])
      expect(problems[0].place).toMatchObject({
        block: faq,
        item,
        definition: { label: "Question" },
        field: { name: "question" },
        locale: "de-DE",
      })

      const kept = { value: "", original: "", replaces: "Warum?" }
      const settled = withItems(faq, "questions", [
        { ...item, translations: { "de-DE": { question: kept } } },
      ])
      expect(problemsIn(faq, errors, [settled], edits)).toHaveLength(1)
      const empty = withItems(faq, "questions", [])
      expect(problemsIn(faq, errors, [empty], edits)).toEqual([])
      // The same when it is not known what was edited.
      expect(problemsIn(faq, errors, [faq], null)).toHaveLength(2)
      expect(problemsIn(faq, errors, [empty], null)).toEqual([])
    })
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
