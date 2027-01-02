/**
 * What the plugin's Store API returns. Written by hand, and compared with the
 * plugin's own types by `__tests__/answers.unit.spec.ts`.
 */

export type RichTextMark =
  | { type: "bold" }
  | { type: "italic" }
  | { type: "link"; attrs: { href: string } }

export type RichTextNode = {
  type: string
  attrs?: { level: number }
  content?: RichTextNode[]
  marks?: RichTextMark[]
  text?: string
}

export type RichTextDocument = { type: "doc"; content: RichTextNode[] }

export type Link = { url: string }

export type Image = {
  url: string
  /** In the language of the answer, or else in the original. Can be `""`. */
  alt: string
  /** In pixels. Both `null` for an SVG that does not state them. */
  width: number | null
  height: number | null
}

/** A product or a collection of Medusa. Load it with Medusa's own Store API. */
export type Reference = { id: string }

/** A category that a post is in, in the language of the answer. */
export type EntryReference = {
  id: string
  title: string
  /** The whole address, which the filter `category` of the list takes. */
  slug: string
  /** Where its page is. */
  url: string
}

/**
 * The value of a field that is not a list of items. An empty text is `""`, an
 * empty link, image or collection `null`, and no products are `[]`.
 */
export type SingleValue =
  | string
  | boolean
  | number
  | RichTextDocument
  | Link
  | Image
  | Reference
  | Reference[]
  | EntryReference[]
  | null

/** An item of a list in a block or an entry. Its `id` stays the same when it is moved. */
export type Item<Fields = Record<string, SingleValue>> = {
  id: string
  fields: Fields
}

/** The value of a field. An empty list is `[]`. */
export type FieldValue = SingleValue | Item[]

export type FieldValues = Record<string, FieldValue>

export type Block<Fields = FieldValues> = {
  id: string
  type: string
  fields: Fields
}

/** An address of the entry. The original's `locale` can be `null`. */
export type Alternate = { locale: string | null; slug: string }

/** An entry as a list has it. */
export type EntrySummary<Fields = FieldValues> = {
  id: string
  type: string
  /** The product that a description is for. `null` for every other type. */
  product_id: string | null
  /** The collection that it is the content of. `null` for every other type. */
  collection_id: string | null
  /** The product category that it is the content of. `null` for every other type. */
  category_id: string | null
  /** The language of the answer. `null` for the original. */
  locale: string | null
  /**
   * `""` for what describes a product, a collection or a category, whose name
   * Medusa has, and for site settings.
   */
  title: string
  /**
   * The whole address. Do not take it for one part of a path. `""` for what
   * describes a product, a collection or a category, and for site settings.
   */
  slug: string
  /** Where the entry is live: the original first, then the other languages. */
  alternates: Alternate[]
  published_at: string
  is_homepage: boolean
  fields: Fields
}

/** An entry with its blocks. */
export type Entry<Fields = FieldValues> = EntrySummary<Fields> & {
  blocks: Block[]
}

/** A draft or an earlier version. Its `slug` can be `""`. */
export type PreviewEntry<Fields = FieldValues> = Omit<
  Entry<Fields>,
  "published_at"
> & { published_at: string | null }

/**
 * The description of a product, the `entry` in the answer of
 * `GET /store/content/products/:product_id`.
 */
export type ProductEntry = Entry<ProductFields> & {
  type: "product"
  product_id: string
  collection_id: null
  category_id: null
}

/**
 * The content of a collection, the `entry` in the answer of
 * `GET /store/content/collections/:collection_id`.
 */
export type CollectionEntry = Entry<CollectionFields> & {
  type: "collection"
  product_id: null
  collection_id: string
  category_id: null
}

/**
 * The content of a product category, the `entry` in the answer of
 * `GET /store/content/categories/:category_id`.
 */
export type CategoryEntry = Entry<CategoryFields> & {
  type: "category"
  product_id: null
  collection_id: null
  category_id: string
}

/**
 * What every page shares, the `entry` in the answer of
 * `GET /store/content/settings`. Its `blocks` are always `[]`.
 */
export type SettingsEntry = Entry<SettingsFields> & {
  type: "settings"
  product_id: null
  collection_id: null
  category_id: null
}

/** An item of a menu, with those below it: at most two levels more. */
export type MenuItem = {
  id: string
  /** Its own, or else the name of what it leads to. Never `""`. */
  label: string
  /** `null` for a heading. */
  link: Link | null
  children: MenuItem[]
}

/** The `menu` in the answer of `GET /store/content/menus/:role`. */
export type Menu = {
  id: string
  /** The place that it is for, such as `header`. */
  role: string
  /** The language of the answer. `null` for the original. */
  locale: string | null
  published_at: string
  items: MenuItem[]
}

/** The answer of `GET /store/content/entries/:type`. */
export type EntryList<Fields = FieldValues> = {
  entries: EntrySummary<Fields>[]
  count: number
  offset: number
  limit: number
}

/**
 * Where a visitor goes on who opened an address at which there is nothing, the
 * `redirect` in the answer of `GET /store/content/redirects`.
 */
export type Redirect = {
  url: string
  /** Whether an editor typed `url`, so that it is meant exactly as it is. */
  is_typed: boolean
}

/** The `fields` of an entry of type `page`. */
export type PageFields = {
  seo_title: string
  seo_description: string
  /** For a link to the page that someone shares. */
  seo_image: Image | null
  hide_from_search: boolean
}

/** The `fields` of an entry of type `product`, the description of a product. */
export type ProductFields = { description: RichTextDocument | null }

/** The `fields` of an entry of type `collection`. */
export type CollectionFields = { description: RichTextDocument | null }

/** The `fields` of an entry of type `category`, for a product category. */
export type CategoryFields = { description: RichTextDocument | null }

/** The `fields` of an entry of type `post`, a post of the blog. */
export type PostFields = {
  /** Plain, and can have line breaks. */
  excerpt: string
  cover: Image | null
  author: string
  /**
   * A day such as `2027-01-31`. The first publish fills it in, so it is `null` only in
   * a draft's preview.
   */
  date: string | null
  /** Only those that visitors can reach, and without one that is deleted. */
  categories: EntryReference[]
  seo_title: string
  seo_description: string
  /** For a link to the post that someone shares. */
  seo_image: Image | null
  hide_from_search: boolean
}

/** The `fields` of an entry of type `post_category`. Its `blocks` are always `[]`. */
export type PostCategoryFields = {
  /** Plain, and can have line breaks. */
  description: string
  seo_title: string
  seo_description: string
  /** For a link to the category that someone shares. */
  seo_image: Image | null
  hide_from_search: boolean
}

/** The `fields` of an entry of type `settings`, the site settings. */
export type SettingsFields = {
  site_name: string
  logo: Image | null
  /** Plain, and can have line breaks. */
  footer_text: string
  email: string
  phone: string
  announcement: string
  social_links: Item<SocialLinkFields>[]
  /** For a page without a title for search engines or one of its own. */
  seo_title: string
  /** For a page without a description for search engines. */
  seo_description: string
  /** For a link to a page without an image of its own. */
  seo_image: Image | null
}

/** The `fields` of a social link. Later versions can add networks. */
export type SocialLinkFields = {
  network:
    | "instagram"
    | "facebook"
    | "tiktok"
    | "youtube"
    | "x"
    | "linkedin"
    | "pinterest"
    | "other"
  link: Link | null
}

/** The `fields` of a block of type `hero`. */
export type HeroFields = {
  heading: string
  text: string
  image: Image | null
  button_label: string
  button_link: Link | null
}

/** The `fields` of a block of type `product_grid`. */
export type ProductGridFields = {
  heading: string
  /** Which of the two next fields to show. The other one is empty. */
  source: "products" | "collection"
  /** In the order to show them. Can have products that a visitor cannot see. */
  products: Reference[]
  collection: Reference | null
  /** The most products to show. */
  limit: number
}

/** The `fields` of a block of type `image_with_text`. */
export type ImageWithTextFields = {
  image: Image | null
  heading: string
  text: string
  /** The side of the text that the image is on. */
  image_side: "left" | "right"
  button_label: string
  button_link: Link | null
}

/** The `fields` of a block of type `rich_text`. */
export type RichTextFields = { content: RichTextDocument | null }

/** The `fields` of a block of type `faq`. */
export type FaqFields = {
  heading: string
  questions: Item<QuestionFields>[]
}

/** The `fields` of a question. The answer is plain and can have line breaks. */
export type QuestionFields = { question: string; answer: string }

/**
 * The `fields` of a block of type `contact_form`. The form itself, with a name, an
 * email address and a message, is the storefront's.
 */
export type ContactFormFields = {
  heading: string
  /** Plain, and can have line breaks. So is the next one. */
  intro: string
  /** What to show once the message is sent. */
  success_message: string
}

/**
 * What to send to `POST /store/content/forms/:entry_id/:block_id`. `website` is a
 * trap: a field that people do not see. A message with something in it is dropped.
 */
export type FormMessage = {
  name: string
  email: string
  message: string
  website?: string
  /** For a check of the store's own, such as the token of a captcha. Not stored. */
  additional_data?: Record<string, unknown> | null
}

/** What is wrong with one field, in the `errors` of an answer with `invalid_form`. */
export type FormError = {
  /** The name of the field. */
  path: string
  code:
    | "invalid_email"
    | "invalid_text"
    | "invalid_type"
    | "required"
    | "too_long"
    | "unknown_field"
  message: string
}

/** The `fields` of a block of type `call_to_action`. */
export type CallToActionFields = {
  heading: string
  text: string
  button_label: string
  button_link: Link | null
}
