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
  type ListRows,
} from "medusa-plugin-storefront-studio/definitions/index"
import { toStoreFields } from "medusa-plugin-storefront-studio/definitions/content"
import type {
  CallToActionFields,
  Entry,
  EntryList,
  EntrySummary,
  FaqFields,
  HeroFields,
  Image,
  ImageWithTextFields,
  PageFields,
  PreviewEntry,
  ProductFields,
  ProductGridFields,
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
const product: ProductFields = { description: document }
const hero: HeroFields = {
  heading: "a",
  text: "b",
  image,
  button_label: "c",
  button_link: { url: "/d" },
}
const productGrid: ProductGridFields = {
  heading: "a",
  source: "products",
  products: [{ id: "prod_2" }, { id: "prod_1" }],
  collection: null,
  limit: 4,
}
const collectionGrid: ProductGridFields = {
  ...productGrid,
  source: "collection",
  products: [],
  collection: { id: "pcol_1" },
}
const imageWithText: ImageWithTextFields = {
  image,
  heading: "a",
  text: "b",
  image_side: "right",
  button_label: "c",
  button_link: { url: "/d" },
}
const richText: RichTextFields = { content: document }
const faq: FaqFields = {
  heading: "a",
  questions: [{ id: "item_1", fields: { question: "b", answer: "c" } }],
}
const callToAction: CallToActionFields = {
  heading: "a",
  text: "b",
  button_label: "c",
  button_link: { url: "/d" },
}

const emptyPage: PageFields = {
  seo_title: "",
  seo_description: "",
  seo_image: null,
  hide_from_search: false,
}
const emptyProduct: ProductFields = { description: null }
const emptyHero: HeroFields = {
  heading: "",
  text: "",
  image: null,
  button_label: "",
  button_link: null,
}
const emptyProductGrid: ProductGridFields = {
  heading: "",
  source: "products",
  products: [],
  collection: null,
  limit: 8,
}
const emptyImageWithText: ImageWithTextFields = {
  image: null,
  heading: "",
  text: "",
  image_side: "left",
  button_label: "",
  button_link: null,
}
const emptyRichText: RichTextFields = { content: null }
const emptyFaq: FaqFields = {
  heading: "",
  questions: [{ id: "item_1", fields: { question: "", answer: "" } }],
}
const emptyCallToAction: CallToActionFields = {
  heading: "",
  text: "",
  button_label: "",
  button_link: null,
}

const fieldsOf = (
  definition: Definition | undefined,
  row: object,
  items?: ListRows
) => toStoreFields(definition!, { ...row }, images, {}, items)

describe("the types of the answers", () => {
  it("are those of the plugin", () => {
    expect(sameTypes).not.toContain(false)
  })

  it("have the fields of every content type", () => {
    // The fields of `settings` get a type here with the route that returns them.
    expect([...contentTypes.keys()]).toEqual(["page", "product", "settings"])
    const type = contentTypes.get("page")
    expect(fieldsOf(type, { ...page, seo_image: "image_1" })).toEqual(page)
    expect(fieldsOf(type, {})).toEqual(emptyPage)
    const productType = contentTypes.get("product")
    expect(fieldsOf(productType, { description: stored })).toEqual(product)
    expect(fieldsOf(productType, {})).toEqual(emptyProduct)
  })

  it("have the fields of every block", () => {
    expect([...blockTypes.keys()]).toEqual([
      "hero",
      "product_grid",
      "image_with_text",
      "rich_text",
      "faq",
      "call_to_action",
    ])
    const inRow = { image: "image_1", button_link: "/d" }
    const heroType = blockTypes.get("hero")
    expect(fieldsOf(heroType, { ...hero, ...inRow })).toEqual(hero)
    expect(fieldsOf(heroType, {})).toEqual(emptyHero)
    const productGridType = blockTypes.get("product_grid")
    const gridRow = {
      ...productGrid,
      products: ["prod_2", "prod_1"],
      collection: "pcol_1",
    }
    expect(fieldsOf(productGridType, gridRow)).toEqual(productGrid)
    expect(
      fieldsOf(productGridType, { ...gridRow, source: "collection" })
    ).toEqual(collectionGrid)
    expect(fieldsOf(productGridType, {})).toEqual(emptyProductGrid)
    const imageWithTextType = blockTypes.get("image_with_text")
    expect(
      fieldsOf(imageWithTextType, { ...imageWithText, ...inRow })
    ).toEqual(imageWithText)
    expect(fieldsOf(imageWithTextType, {})).toEqual(emptyImageWithText)
    const richTextType = blockTypes.get("rich_text")
    expect(fieldsOf(richTextType, { content: stored })).toEqual(richText)
    expect(fieldsOf(richTextType, {})).toEqual(emptyRichText)
    const faqType = blockTypes.get("faq")
    const questions = (row: object) => ({
      questions: [{ row: { id: "item_1", ...row } }],
    })
    expect(
      fieldsOf(faqType, { heading: "a" }, questions({ question: "b", answer: "c" }))
    ).toEqual(faq)
    expect(fieldsOf(faqType, {}, questions({}))).toEqual(emptyFaq)
    expect(fieldsOf(faqType, {})).toEqual({ ...emptyFaq, questions: [] })
    const callToActionType = blockTypes.get("call_to_action")
    expect(
      fieldsOf(callToActionType, { ...callToAction, button_link: "/d" })
    ).toEqual(callToAction)
    expect(fieldsOf(callToActionType, {})).toEqual(emptyCallToAction)
  })
})
