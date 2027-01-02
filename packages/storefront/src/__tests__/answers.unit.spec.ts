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
import type {
  StoreMenu,
  StoreMenuItem,
} from "medusa-plugin-storefront-studio/api/store/content/menus/store-menu"
import type { StoreRedirect } from "medusa-plugin-storefront-studio/api/store/content/redirects/find-redirect"
// The package does not export these two. They are types only, so nothing is loaded.
import type { FormError as StoreFormError } from "../../node_modules/medusa-plugin-storefront-studio/.medusa/server/src/modules/storefront-studio/errors.js"
import type { FormFields } from "../../node_modules/medusa-plugin-storefront-studio/.medusa/server/src/modules/storefront-studio/form-messages.js"
import {
  blockTypes,
  contentTypes,
  type Definition,
  type ListRows,
} from "medusa-plugin-storefront-studio/definitions/index"
import { toStoreFields } from "medusa-plugin-storefront-studio/definitions/content"
import type { BuiltInBlockComponents } from "../content-blocks.js"
import type {
  CallToActionFields,
  CategoryFields,
  CollectionFields,
  ContactFormFields,
  Entry,
  EntryList,
  EntrySummary,
  FaqFields,
  FormError,
  FormMessage,
  HeroFields,
  Image,
  ImageWithTextFields,
  Menu,
  MenuItem,
  PageFields,
  PostCategoryFields,
  PostFields,
  PreviewEntry,
  ProductFields,
  ProductGridFields,
  Redirect,
  RichTextDocument,
  RichTextFields,
  SettingsFields,
  SocialLinkFields,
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
  // The items hold items, which cannot be written out without an end.
  IsSame<Omit<Menu, "items">, Omit<StoreMenu, "items">>,
  IsSame<Omit<MenuItem, "children">, Omit<StoreMenuItem, "children">>,
  IsSame<keyof Menu | keyof MenuItem, keyof StoreMenu | keyof StoreMenuItem>,
  IsSame<Redirect, StoreRedirect>,
  IsSame<FormError, StoreFormError>,
  // The route takes the trap and the store's own data out first.
  IsSame<Omit<FormMessage, "website" | "additional_data">, FormFields>,
] = [true, true, true, true, true, true, true, true, true, true]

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
const targets = new Map([
  [
    "post_category:sfentry_1",
    { name: "a", slug: "b", url: "/blog/categories/b" },
  ],
])

const page: PageFields = {
  seo_title: "a",
  seo_description: "b",
  seo_image: image,
  hide_from_search: true,
}
const categoryOfPost = {
  id: "sfentry_1",
  title: "a",
  slug: "b",
  url: "/blog/categories/b",
}
const post: PostFields = {
  ...page,
  excerpt: "a",
  cover: image,
  author: "b",
  date: "2027-01-31",
  categories: [categoryOfPost],
}
const category: PostCategoryFields = { ...page, description: "a" }
const product: ProductFields = { description: document }
const described: CollectionFields & CategoryFields = { description: document }
const settings: SettingsFields = {
  site_name: "a",
  logo: image,
  footer_text: "b",
  email: "c",
  phone: "d",
  announcement: "e",
  social_links: [{ id: "item_1", fields: { network: "x", link: { url: "/f" } } }],
  seo_title: "g",
  seo_description: "h",
  seo_image: image,
}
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

const contactForm: ContactFormFields = {
  heading: "a",
  intro: "b",
  success_message: "c",
}

const emptyPage: PageFields = {
  seo_title: "",
  seo_description: "",
  seo_image: null,
  hide_from_search: false,
}
const emptyPost: PostFields = {
  ...emptyPage,
  excerpt: "",
  cover: null,
  author: "",
  date: null,
  categories: [],
}
const emptyCategory: PostCategoryFields = { ...emptyPage, description: "" }
const emptyProduct: ProductFields = { description: null }
const emptyDescribed: CollectionFields & CategoryFields = { description: null }
const emptySettings: SettingsFields = {
  site_name: "",
  logo: null,
  footer_text: "",
  email: "",
  phone: "",
  announcement: "",
  social_links: [{ id: "item_1", fields: { network: "instagram", link: null } }],
  seo_title: "",
  seo_description: "",
  seo_image: null,
}
/** Every block, which `tsc` compares with the type. */
const blocks: Record<keyof BuiltInBlockComponents, true> = {
  hero: true,
  product_grid: true,
  image_with_text: true,
  rich_text: true,
  faq: true,
  contact_form: true,
  call_to_action: true,
}
/** Every network, which `tsc` compares with the type. */
const networks: Record<SocialLinkFields["network"], true> = {
  instagram: true,
  facebook: true,
  tiktok: true,
  youtube: true,
  x: true,
  linkedin: true,
  pinterest: true,
  other: true,
}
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
const emptyContactForm: ContactFormFields = {
  heading: "",
  intro: "",
  success_message: "",
}

const fieldsOf = (
  definition: Definition | undefined,
  row: object,
  items?: ListRows
) => toStoreFields(definition!, { ...row }, { images, targets }, {}, items)

describe("the types of the answers", () => {
  it("are those of the plugin", () => {
    expect(sameTypes).not.toContain(false)
  })

  it("have the fields of every content type", () => {
    // A menu has an answer of its own.
    expect([...contentTypes.keys()]).toEqual([
      "page",
      "product",
      "collection",
      "category",
      "settings",
      "menu",
      "post",
      "post_category",
    ])
    const type = contentTypes.get("page")
    expect(fieldsOf(type, { ...page, seo_image: "image_1" })).toEqual(page)
    expect(fieldsOf(type, {})).toEqual(emptyPage)
    const postType = contentTypes.get("post")
    const named = {
      cover: "image_1",
      seo_image: "image_1",
      categories: ["sfentry_1", "sfentry_gone"],
    }
    expect(fieldsOf(postType, { ...post, ...named })).toEqual(post)
    expect(fieldsOf(postType, {})).toEqual(emptyPost)
    const categoryType = contentTypes.get("post_category")
    expect(
      fieldsOf(categoryType, { ...category, seo_image: "image_1" })
    ).toEqual(category)
    expect(fieldsOf(categoryType, {})).toEqual(emptyCategory)
    const productType = contentTypes.get("product")
    expect(fieldsOf(productType, { description: stored })).toEqual(product)
    expect(fieldsOf(productType, {})).toEqual(emptyProduct)
    for (const name of ["collection", "category"]) {
      const type = contentTypes.get(name)
      expect(fieldsOf(type, { description: stored })).toEqual(described)
      expect(fieldsOf(type, {})).toEqual(emptyDescribed)
    }
    const settingsType = contentTypes.get("settings")
    const inRow = { logo: "image_1", seo_image: "image_1" }
    const links = (row: object) => ({
      social_links: [{ row: { id: "item_1", ...row } }],
    })
    expect(
      fieldsOf(
        settingsType,
        { ...settings, ...inRow },
        links({ network: "x", link: "/f" })
      )
    ).toEqual(settings)
    expect(fieldsOf(settingsType, {}, links({}))).toEqual(emptySettings)
    expect(fieldsOf(settingsType, {})).toEqual({
      ...emptySettings,
      social_links: [],
    })
  })

  it("have every network of a social link", () => {
    const { social_links } = contentTypes.get("settings")!.fields
    const { network } = social_links.kind === "list" ? social_links.fields : {}
    expect(network?.options?.map(({ value }) => value)).toEqual(
      Object.keys(networks)
    )
  })

  it("have the fields of every block", () => {
    expect([...blockTypes.keys()]).toEqual(Object.keys(blocks))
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
    const contactFormType = blockTypes.get("contact_form")
    expect(fieldsOf(contactFormType, { ...contactForm })).toEqual(contactForm)
    expect(fieldsOf(contactFormType, {})).toEqual(emptyContactForm)
    const callToActionType = blockTypes.get("call_to_action")
    expect(
      fieldsOf(callToActionType, { ...callToAction, button_link: "/d" })
    ).toEqual(callToAction)
    expect(fieldsOf(callToActionType, {})).toEqual(emptyCallToAction)
  })
})
