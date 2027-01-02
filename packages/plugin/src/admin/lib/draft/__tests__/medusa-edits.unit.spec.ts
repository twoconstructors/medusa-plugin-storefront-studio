/// <reference types="jest" />
import type { DefinitionDescription, FieldKind } from "../../../../definitions"
import { itemsOf, withItems, withKey, type EditedItem } from "../blocks"
import {
  blockFieldPath,
  translationPath,
  type EditedContent,
} from "../draft-parts"
import { editsOf, type MedusaEdit } from "../medusa-edits"

const define = (
  type: string,
  kinds: Record<string, FieldKind>
): DefinitionDescription => ({
  type,
  label: type,
  description: null,
  fields: Object.entries(kinds).map(([name, kind]) => ({
    name,
    kind,
    label: name,
    required: false,
    translatable: true,
  })),
  together: [],
})

const PAGE = define("page", { seo_title: "text" })
const HERO = define("hero", {
  heading: "text",
  image: "image",
  link: "link",
  body: "rich_text",
})

const text = (value: string, replaces?: string) => ({
  value,
  original: "",
  ...(replaces !== undefined && { replaces }),
})
const block = withKey({
  id: "a",
  type: "hero",
  locales: null,
  fields: { heading: "", image: "", link: "", body: "" },
  translations: { de: { heading: text("Hallo") } },
})
const CONTENT: EditedContent = {
  title: "About",
  slug: "about",
  sales_channel_ids: null,
  fields: { seo_title: "" },
  translations: {
    de: { is_enabled: true, slug: "", title: text("Über"), fields: {} },
  },
  blocks: [block],
}

const TITLE = translationPath("title", "de")
const HEADING = "blocks.a.translations.de.heading"
const inBlock = (name: string, locale = "de") =>
  translationPath(blockFieldPath(block.key, name), locale)

const edit = (path: string, medusa: string, locale = "de"): MedusaEdit => ({
  path,
  locale,
  published: "Was",
  medusa,
})
const editsIn = (edits: MedusaEdit[], content = CONTENT) =>
  editsOf(edits, content, PAGE, [HERO], ["lv", "de"])

describe("editsOf", () => {
  it("lists them in the form's order, and last those that cannot be chosen", () => {
    const edits = editsIn([
      edit("blocks.a.translations.sv.image", "image_1", "sv"),
      edit("translations.de.fields.seo_title", "Wir"),
      edit("translations.fr.title", "Nous", "fr"),
      edit("blocks.a.translations.de.image", "image_2"),
      edit("blocks.gone.translations.de.heading", "Weg"),
      edit(HEADING, "Servus"),
      edit("translations.lv.title", "Par", "lv"),
    ])
    expect(edits.map(({ place }) => place.path)).toEqual([
      "translations.lv.title",
      inBlock("heading"),
      inBlock("image"),
      "translations.de.fields.seo_title",
      "translations.fr.title",
      inBlock("image", "sv"),
    ])
    expect(edits[1]).toMatchObject({
      place: { block, field: { name: "heading" }, locale: "de" },
      locale: "de",
      draft: "Hallo",
      published: "Was",
      medusa: "Servus",
      usable: "Servus",
      isSettled: false,
    })
    expect(edits[0]).toMatchObject({ draft: "", isSettled: false })
  })

  it("finds those in the items of a list, until an item is removed", () => {
    const FAQ = define("faq", { questions: "list" })
    FAQ.fields[0] = {
      ...FAQ.fields[0],
      translatable: false,
      fields: define("item", { question: "text" }).fields,
    }
    const faq = withKey({
      id: "f",
      type: "faq",
      locales: null,
      fields: {
        questions: ["q", "r"].map((id) => ({
          id,
          fields: { question: "" },
          translations: { de: { question: text(`Alt ${id}`) } },
        })),
      },
      translations: {},
    })
    const [first, second] = itemsOf(faq, "questions")
    const edits = ["r", "q"].map((id) =>
      edit(`blocks.f.fields.questions.${id}.translations.de.question`, "Neu")
    )
    const editsWith = (...items: EditedItem[]) =>
      editsOf(
        edits,
        { ...CONTENT, blocks: [withItems(faq, "questions", items)] },
        PAGE,
        [FAQ],
        ["de"]
      )
    expect(editsWith(first, second)).toMatchObject([
      { place: { item: first }, draft: "Alt q", isSettled: false },
      { place: { item: second }, draft: "Alt r", isSettled: false },
    ])
    expect(editsWith(second)).toHaveLength(1)
  })

  it("is settled by the same text, or by one that names Medusa's", () => {
    const settled = (medusa: string, value: string, replaces?: string) => {
      const content = {
        ...CONTENT,
        translations: {
          de: { ...CONTENT.translations.de, title: text(value, replaces) },
        },
      }
      return editsIn([edit(TITLE, medusa)], content)[0].isSettled
    }
    expect(settled("Wir", "Über")).toBe(false)
    expect(settled("Wir", "Wir")).toBe(true)
    expect(settled("Wir", "Über", "Wir")).toBe(true)
    expect(settled("Wir", "", "Wir")).toBe(true)
    // It was edited once more since.
    expect(settled("Wir!", "Über", "Wir")).toBe(false)
    // Removed in Medusa.
    expect(settled("", "Über")).toBe(false)
    expect(settled("", "Über", "")).toBe(true)
    // A draft stores a text of only spaces as an empty one.
    expect(settled("  ", "")).toBe(true)
  })

  it("has Medusa's text as a draft stores it, unless that would refuse it", () => {
    const usable = (name: string, medusa: string) =>
      editsIn([edit(`blocks.a.translations.de.${name}`, medusa)])[0].usable
    expect(usable("link", " /laden ")).toBe("/laden")
    expect(usable("link", "javascript:alert(1)")).toBeUndefined()
    expect(usable("body", "")).toBe("")
    expect(usable("body", "Nur Text")).toBeUndefined()
    expect(usable("heading", " ")).toBe("")
  })
})
