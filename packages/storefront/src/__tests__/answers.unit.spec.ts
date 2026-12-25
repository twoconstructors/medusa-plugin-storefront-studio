/**
 * Compares the types, which are written by hand, with the plugin. Where the
 * plugin's own types say it all, `tsc` does it, so a difference fails the
 * typecheck and not the test run. The fields come from its definitions.
 */
import type {
  StoreEntry,
  StoreEntryList,
  WholeStoreEntry,
} from "medusa-plugin-storefront-studio/api/store/content/entries/store-entry"
import {
  blockTypes,
  contentTypes,
  type Definition,
} from "medusa-plugin-storefront-studio/definitions/index"
import { toStoreFields } from "medusa-plugin-storefront-studio/definitions/content"
import type {
  Entry,
  EntryList,
  EntrySummary,
  HeroFields,
  Image,
  PageFields,
  PreviewEntry,
  RichTextDocument,
  RichTextFields,
} from "../types.js"

/** The same type written out, whatever it was put together from. */
type Plain<T> = T extends object ? { [Key in keyof T]: Plain<T[Key]> } : T
type IsSame<A, B> =
  (<T>() => T extends Plain<A> ? 1 : 2) extends <T>() => T extends Plain<B>
    ? 1
    : 2
    ? true
    : false

const sameTypes: [
  IsSame<EntrySummary, StoreEntry>,
  IsSame<EntryList, StoreEntryList>,
  IsSame<Entry, WholeStoreEntry>,
  IsSame<PreviewEntry, WholeStoreEntry<string | null>>,
] = [true, true, true, true]

const document: RichTextDocument = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }],
}
const stored = JSON.stringify(document)

const image: Image = {
  url: "https://files.example.com/a.png",
  alt: "a",
  width: 300,
  height: null,
}
const images = new Map([["image_1", image]])

const page: PageFields = {
  seo_title: "a",
  seo_description: "b",
  seo_image: image,
  hide_from_search: true,
}
const hero: HeroFields = {
  heading: "a",
  text: "b",
  image,
  button_label: "c",
  button_link: { url: "/d" },
}
const richText: RichTextFields = { content: document }

const emptyPage: PageFields = {
  seo_title: "",
  seo_description: "",
  seo_image: null,
  hide_from_search: false,
}
const emptyHero: HeroFields = {
  heading: "",
  text: "",
  image: null,
  button_label: "",
  button_link: null,
}
const emptyRichText: RichTextFields = { content: null }

const fieldsOf = (definition: Definition | undefined, row: object) =>
  toStoreFields(definition!, { ...row }, images)

describe("the types of the answers", () => {
  it("are those of the plugin", () => {
    expect(sameTypes).not.toContain(false)
  })

  it("have the fields of every content type", () => {
    expect([...contentTypes.keys()]).toEqual(["page"])
    const type = contentTypes.get("page")
    expect(fieldsOf(type, { ...page, seo_image: "image_1" })).toEqual(page)
    expect(fieldsOf(type, {})).toEqual(emptyPage)
  })

  it("have the fields of every block", () => {
    expect([...blockTypes.keys()].sort()).toEqual(["hero", "rich_text"])
    const heroType = blockTypes.get("hero")
    expect(
      fieldsOf(heroType, { ...hero, image: "image_1", button_link: "/d" })
    ).toEqual(hero)
    expect(fieldsOf(heroType, {})).toEqual(emptyHero)
    const richTextType = blockTypes.get("rich_text")
    expect(fieldsOf(richTextType, { content: stored })).toEqual(richText)
    expect(fieldsOf(richTextType, {})).toEqual(emptyRichText)
  })
})
