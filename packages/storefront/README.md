# medusa-storefront-studio-react

React components for a storefront that shows content from [`medusa-plugin-storefront-studio`](../plugin/README.md). It needs React 19, and works in any React framework. The two are released together: use the same version of both.

> **Beta.** Until version 1.0.0, any API can change between versions. What breaks is in [the changelog](../../CHANGELOG.md), and always comes with a new middle number, such as 0.5.0. npm does not install one by itself when your `package.json` has a range such as `^0.4.0`.

```sh
npm install medusa-storefront-studio-react
```

```tsx
import { ContentBlocks, RichText } from "medusa-storefront-studio-react"

const Hero = ({ fields }) => <h1>{fields.heading}</h1>
const Text = ({ fields }) => <RichText content={fields.content} />

<ContentBlocks
  blocks={entry.blocks}
  components={{ hero: Hero, rich_text: Text }}
/>
```

- **`ContentBlocks`** renders each block with your component for its type, which gets the block's `id`, `type` and `fields`. A block of a type that has no component is left out.
- **`BuiltInBlockComponents`** is the type of a map with a component for every block of the plugin. Give yours that type, and TypeScript names the blocks that it lacks, also after an update that adds one. `BlockComponents` is the one that `ContentBlocks` takes, where each can be missing and your store's own blocks can be added.
- **`RichText`** renders the document in a rich text field, as plain HTML elements without classes. It never renders HTML from the content, and shows a link that is not safe as its text.
- **`createContentClient`** has a function for each route of the Store API: [Load the content](#load-the-content).
- **Types** for the answers of the Store API, such as `Entry<PageFields>`, `Entry<PostFields>`, `ProductEntry`, `CollectionEntry`, `CategoryEntry`, `SettingsEntry`, `Menu`, `PreviewEntry`, `Block<HeroFields>` and `Image`. Each block of the plugin has a type for its `fields`: `HeroFields`, `ProductGridFields`, `ImageWithTextFields`, `RichTextFields`, `FaqFields`, `ContactFormFields` and `CallToActionFields`. `FormMessage` is what a contact form sends, and `FormError` one of the `errors` in the answer when a field is wrong. A list in a block, such as the `questions` of an FAQ, is an array of `Item`, each with an `id` for React's `key` and its own `fields`. An image has its `width` and `height`, or `null` for both: give them to your `<img>`, so that the page does not jump while it loads.

A `ProductGridFields` has only the ids of products and of a collection, because prices and stock belong to Medusa's own Store API. Load the products there, keep the chosen order, leave out what it does not return, and only then cut at `limit`. The grid of [`apps/storefront`](../../apps/storefront/components/product-grid.tsx) does all of that.

Both components render on a server.

### Load the content

`createContentClient` takes what asks Medusa, which is the `client` of [Medusa's JS SDK](https://docs.medusajs.com/resources/js-sdk):

```ts
import Medusa from "@medusajs/js-sdk"
import { createContentClient, type PageFields } from "medusa-storefront-studio-react"

const sdk = new Medusa({ baseUrl: "https://store.example.com", publishableKey: "pk_…" })
const content = createContentClient(sdk.client)

const home = await content.getHomepage({ locale: "lv-LV" })
const page = await content.getEntry<PageFields>("page", "about/team")
const posts = await content.listEntries("post", { limit: 10, offset: 0 })
```

| Function | What it gives back |
| --- | --- |
| `getHomepage`, `getEntry(type, slug)` | An entry with its blocks |
| `listEntries(type, { limit, offset, category })` | The entries of a type, without their blocks, and their `count` |
| `getProductContent(id)`, `getCollectionContent(id)`, `getCategoryContent(id)` | The content for a product, a collection or a category of Medusa |
| `getSettings`, `getMenu(role)` | What every page shares, and a menu |
| `getRedirect(path)` | Where a visitor goes on who opened an old address |
| `getPreview(id, token)` | A draft, or `"refused"` for a bad token and `"missing"` for what the storefront does not show |

- **Each takes `{ locale }` last,** the code of a language that the store has. Without one, the answer is in the original. When your publishable key has several sales channels, name the one to answer for with `sales_channel_id` beside it, or for every request in the second argument, as `{ query: { sales_channel_id: "sc_…" } }`.
- **`null` means that there is nothing,** where the Store API answers with a `404`. Any other problem throws the client's error.
- **A cache** goes into the second argument, which is for every request. A preview gets its `query` and `headers`, but is never cached. In Next.js: `createContentClient(sdk.client, { next: { tags: ["content"], revalidate: 3600 } })`.
- **Without the SDK,** give it an object with a function `fetch(path, { query, headers, … })` that gives back the JSON, and throws an error with the `status` for an answer that is not OK. That is the type `StoreClient`.

It loads only content. Products, prices and carts are Medusa's, and the SDK has them. It does not send forms either, because the SDK's error leaves out what is wrong with each field: see [the example's form](../../apps/storefront/lib/contact-form.ts).

### Product pages

The rich description of a product is a `ProductEntry`, the `entry` in the answer of [`GET /store/content/products/:product_id`](../plugin/README.md#get-storecontentproductsproduct_id). Load the product from Medusa's own Store API, and ask for its description with its id:

```tsx
{entry?.fields.description ? (
  <RichText content={entry.fields.description} />
) : (
  <p>{product.description}</p>
)}
{entry && <ContentBlocks blocks={entry.blocks} components={components} />}
```

A `404` means that there is none to show, so show Medusa's plain one. The preview has the description of a product that is not published too, which Medusa does not return: show the description and the blocks alone.

Keep the page in one language. The plugin answers in the original when the store does not have the language that you ask for, and for its `defaultLocale`, but Medusa goes on serving the translations of a language that was removed. So check the language with `GET /store/locales` first, ask for the product and the description in it, and when the description's `locale` is another, `null` for the original, load the product in that one. Do the same in the preview, and load the products of a grid in the entry's `locale`.

`apps/storefront` does all of that: [`product-page.ts`](../../apps/storefront/lib/product-page.ts) loads what the page shows, and [`product-content.tsx`](../../apps/storefront/components/product-content.tsx) shows it.

### Collection and category pages

The page that lists the products of a collection or a category can have a text and blocks above them: a `CollectionEntry` from [`GET /store/content/collections/:collection_id`](../plugin/README.md#get-storecontentcollectionscollection_id-and-categoriescategory_id), or a `CategoryEntry` from `GET /store/content/categories/:category_id`. Render them as on a product page, and keep the page in one language in the same way. The `description` can be `null` when there are blocks alone: show Medusa's plain one of the category then. In `apps/storefront`, [`listings.ts`](../../apps/storefront/lib/listings.ts) loads what both pages show, and [`listing-content.tsx`](../../apps/storefront/components/listing-content.tsx) shows it.

### Site settings

The name, the logo, the footer and whatever else every page shares are a `SettingsEntry`, the `entry` in the answer of [`GET /store/content/settings`](../plugin/README.md#get-storecontentsettings):

```tsx
import type { SettingsEntry } from "medusa-storefront-studio-react"

const Footer = ({ settings }: { settings: SettingsEntry | null }) => (
  <footer>
    <p>{settings?.fields.footer_text}</p>
    {settings?.fields.social_links.map(
      ({ id, fields: { network, link } }) =>
        link && (
          <a key={id} href={link.url}>
            {network}
          </a>
        )
    )}
  </footer>
)
```

A `404` means that no settings are published yet, so render the page without them. `seo_title`, `seo_description` and `seo_image` are for a page that has none of its own. The plugin does not put them into the answer for the page: do it where you write the page's metadata, and use the page's own `title` before the settings' `seo_title`.

`email` and `phone` are whatever the editor wrote. When you make a `mailto:` or a `tel:` link of one, encode it, and do so only when it is nothing but an address or a number, so that the text cannot add a copy to the message or a code for the phone.

`apps/storefront` does all of that: [`site-frame.tsx`](../../apps/storefront/components/site-frame.tsx) puts the header and the footer around a page in its language, [`contact.ts`](../../apps/storefront/lib/contact.ts) makes the two links, and [`metadata.ts`](../../apps/storefront/lib/metadata.ts) has the texts for search engines.

### Menus

A `Menu` is the `menu` in the answer of [`GET /store/content/menus/:role`](../plugin/README.md#get-storecontentmenusrole): a finished tree, with a name for every item and without what a visitor cannot see now.

```tsx
import type { MenuItem } from "medusa-storefront-studio-react"

const Items = ({ items }: { items: MenuItem[] }) => (
  <ul>
    {items.map(({ id, label, link, children }) => (
      <li key={id}>
        {link ? <a href={link.url}>{label}</a> : <span>{label}</span>}
        {children.length > 0 && <Items items={children} />}
      </li>
    ))}
  </ul>
)
```

A `404` means that nobody has published a menu for the place yet. [`site-menu.tsx`](../../apps/storefront/components/site-menu.tsx) of `apps/storefront` shows the header's and the footer's.

### Languages in addresses

The plugin gives an address in the visitor's language, such as `/par-mums`, but does not know how your storefront says which language that is. Put it before each `url` that starts with `/`: in a menu, in a button, and in a rich text with `linkTo`:

```tsx
<RichText content={content} linkTo={(url) => (url.startsWith("/") ? `/lv${url}` : url)} />
```

`apps/storefront` has the language as the first part of an address, as in `/lv/par-mums`, and nothing for the original. A page whose own address is the same as a language, such as `it`, or starts with one, such as `it/support`, cannot be opened there. [`proxy.ts`](../../apps/storefront/proxy.ts) takes the language off the address and gives it to the routes, which are all in `app/[locale]`, so each is there once. [`languages.ts`](../../apps/storefront/lib/languages.ts) gives the links of a page their language, and [`blocks.tsx`](../../apps/storefront/components/blocks.tsx) hands that to each block.

Say which language a page is in, and where its others are. An entry's `alternates` has every language that it is live in. In the example, [`versions.ts`](../../apps/storefront/lib/versions.ts) makes the canonical address and the `hreflang` tags of them, and [`language-switcher.tsx`](../../apps/storefront/components/language-switcher.tsx) a link for each. The tags need whole addresses, so set `STOREFRONT_URL` to where visitors open your storefront. `lang` on `<html>` is the visitor's language. Set `DEFAULT_LOCALE` to what your originals are in, the same as the plugin's option `defaultLocale`: a page that is not an entry, such as a product or the blog, has no `alternates` to read it from.

### Your store's own blocks

A block that your store [defines itself](../plugin/README.md#your-own-blocks) needs a component like any other. Write the type of its `fields` yourself, next to the component:

```tsx
import type { Block, Image, Item } from "medusa-storefront-studio-react"

type TestimonialFields = { quote: string; author: string; photo: Image | null }

export const Testimonial = ({ fields }: Block<TestimonialFields>) => (
  <blockquote>{fields.quote}</blockquote>
)

// A block with a list: each item has an `id` and its own `fields`.
type MemberFields = { name: string; role: string; photo: Image | null }
type TeamFields = { heading: string; members: Item<MemberFields>[] }
```

| Field in the definition | Type |
| --- | --- |
| `text`, `textarea` | `string`, and `""` when it is empty |
| `date` | `string \| null`, a day such as `"2027-01-31"` |
| `richText` | `RichTextDocument \| null` |
| `image` | `Image \| null` |
| `link` | `Link \| null` |
| `select` | the values of its options, as `"left" \| "right"` |
| `number`, `boolean` | `number`, `boolean` |
| `products` | `Reference[]` |
| `collection` | `Reference \| null` |
| `list` | `Item<…>[]` |

Then add the component under the block's type, as `components={{ testimonial: Testimonial }}`. Keep it until no live page has the block: one that is [switched off](../plugin/README.md#switch-off-change-or-remove-a-block) is still on the pages that had it. The [Testimonial](../../apps/storefront/components/testimonial.tsx) and the [Team](../../apps/storefront/components/team.tsx) of `apps/storefront` are complete examples.

### A blog

A post is an `Entry<PostFields>` and a category an `Entry<PostCategoryFields>`. The list of posts is an `EntryList<PostFields>`, without blocks and with the newest `date` first:

```tsx
import type { EntryList, PostFields } from "medusa-storefront-studio-react"

// Of GET /store/content/entries/post?limit=10&offset=0
const Posts = ({ posts }: { posts: EntryList<PostFields> }) => (
  <ul>
    {posts.entries.map(({ id, slug, title, fields }) => (
      <li key={id}>
        <a href={`/blog/${slug}`}>{title}</a>
        <p>{fields.excerpt}</p>
        {fields.categories.map((category) => (
          <a key={category.id} href={category.url}>
            {category.title}
          </a>
        ))}
      </li>
    ))}
  </ul>
)
```

- **A category's posts** come from the same route with `&category=` and the category's `slug`, in the same language.
- **Show `date` in one time zone,** such as UTC, or some visitors read the day before.
- **The `url` of a category** has no language before it: [put yours there](#languages-in-addresses), as with every link.

`apps/storefront` has a blog at `/blog`, with pages of ten posts: [`blog.ts`](../../apps/storefront/lib/blog.ts) asks for the posts, and [`blog-page.tsx`](../../apps/storefront/components/blog-page.tsx) has the pages at `/blog`, `/blog/harvest` and `/blog/categories/news`. A content page with the address `blog` cannot be opened there, because the list is at it.

### Your store's own content types

An entry of a type that your store [defines itself](../plugin/README.md#your-own-content-types) is an `Entry` with your fields, whose types are those of the table above. In the list of a type it is an `EntrySummary`, which has no blocks, and in the preview a `PreviewEntry`:

```tsx
import {
  ContentBlocks,
  type Entry,
  type Image,
  type PageFields,
} from "medusa-storefront-studio-react"
// The map of your components, as for a page.
import { components } from "./blocks"

// With the fields of a page for search engines, when your type has them too.
type ShopFields = PageFields & {
  address: string
  photo: Image | null
  opened_on: string | null
}

const Shop = ({ shop }: { shop: Entry<ShopFields> }) => (
  <article>
    <h1>{shop.title}</h1>
    <address>{shop.fields.address}</address>
    <ContentBlocks blocks={shop.blocks} components={components} />
  </article>
)
```

`apps/storefront` has shop locations as an example: [`shops.ts`](../../apps/storefront/lib/shops.ts) loads them, [`shop-content.tsx`](../../apps/storefront/components/shop-content.tsx) shows one, live and in the preview, and [`shop-page.tsx`](../../apps/storefront/components/shop-page.tsx) has the pages at `/locations` and `/locations/riga`.

## Cached pages

A storefront that asks Medusa for the same menu on every visit does work for nothing. Keep the content in a cache instead, and drop it when the store says that something has changed. `apps/storefront` does so for Next.js, with four parts:

1. [`medusa.ts`](../../apps/storefront/lib/medusa.ts) has `cachedClient`, which gives every answer of the content one tag, and [`content.ts`](../../apps/storefront/lib/content.ts) uses it for all but the preview.
2. [`app/api/revalidate/route.ts`](../../apps/storefront/app/api/revalidate/route.ts) drops everything with that tag, for a request that has the secret. It does so twice, the second time 5 seconds later, for an answer that was on its way during the change.
3. [`next.config.ts`](../../apps/storefront/next.config.ts) has `isrFlushToDisk: false`, which keeps the cache in memory. From the disk, old content would be back after a restart.
4. In the store, the subscriber [`refresh-storefront.ts`](../../apps/store/src/subscribers/refresh-storefront.ts) calls that route after each event that can change a page. It needs the storefront's address in `STOREFRONT_URL`.

Set `REVALIDATE_SECRET` to the same long random text in the store and in the storefront. Without it, the storefront caches nothing.

- **One tag for everything,** because the title and the address of one page can be in the menu, or in a link, on every other. Each page is made of new answers on its next visit, and not before.
- **What is not cached:** the preview, whose drafts are not public; and products, prices, collections and categories, which belong to Medusa.
- **The store's languages** are kept for a minute, because a change of them sends no event. An address that could be one of a language that was just added, such as `/lv`, asks again after 5 seconds.
- **When the store cannot reach the storefront,** Medusa logs an error, and a visitor gets the old content for an hour at most. The same goes for a change that sends no event, such as one that is made in the database.
- **Several servers:** Next.js keeps its cache on each server, and the call reaches only one of them. Give them [a shared cache](https://nextjs.org/docs/app/guides/self-hosting#shared-cache), or leave the secret out.

## The preview page

`PreviewConnection` connects the page that the editor shows in its frame:

```tsx
"use client"

import { PreviewConnection } from "medusa-storefront-studio-react/preview"

<PreviewConnection
  adminUrl="https://admin.example.com"
  onRefresh={() => …}
  onToken={(token) => …}
/>
```

- **`adminUrl`** is where Medusa's admin is. Messages from any other address are ignored.
- **`onRefresh`** is called after each save. Fetch the draft again, without a reload, so that the page does not scroll. A reload would also lose the newest token.
- **`onToken`** is called with a new token before the old one expires. Fetch with it at once, and from then on.

Render it also when the token is refused, because only the editor can send a new one. It tells the editor that the page is there; without it, the editor hides the page after 10 seconds and says that the storefront does not answer. While the page is in the editor's frame, its links are not followed, its forms are not sent, and it cannot open windows. Outside a frame, the component does nothing.

Load no analytics or other third-party scripts on the preview page, because its address has the token.

[`apps/storefront`](../../apps/storefront) is a complete example. Its `proxy.ts` has the headers that the preview page needs.

A preview page without React uses what the component is made of. Call it in the browser, and call what it gives back when the page goes away:

```ts
import { connectToEditor } from "medusa-storefront-studio-react/connect"

const disconnect = connectToEditor(window, "https://admin.example.com", {
  onRefresh: () => …,
  onToken: (token) => …,
})
```

## Start from the Next.js example

[`apps/storefront`](../../apps/storefront) is a small storefront for Next.js 16 with the App Router. Nothing in it is a dependency of this package: copy what you need into your own storefront and change it there.

| What it does | Files to copy |
| --- | --- |
| Asks Medusa for content, and needs the settings in [`.env.template`](../../apps/storefront/.env.template) and the package `@medusajs/js-sdk` | `lib/settings.ts`, `lib/medusa.ts`, `lib/content.ts` |
| Has a language in its addresses, and tells browsers and search engines about it | `proxy.ts`, `app/[locale]/layout.tsx`, `lib/language-codes.ts`, `lib/languages.ts`, `lib/versions.ts`, `components/language-switcher.tsx` |
| Shows the blocks, one component for each | `components/blocks.tsx` and the components that it imports, `lib/products.ts` and `components/product-cards.tsx` for the product grid, `lib/contact-form.ts` for the form, and `serverFunctions: false` of `next.config.ts`, so that `next dev` does not print what a visitor wrote |
| Shows pages and the homepage, redirects from addresses at which there is nothing, and says so when Medusa does not answer | `page.tsx`, `[...slug]/page.tsx`, `not-found.tsx` and `error.tsx` in `app/[locale]`, `components/live-page.tsx`, `components/page-content.tsx`, `lib/metadata.ts`, `lib/moved.ts` |
| Puts the site settings and the menus around a page | `components/site-frame.tsx` with the header, the footer and the menu, `lib/contact.ts` |
| Shows a product with its rich description | `components/product-page.tsx`, `components/product-content.tsx`, `lib/product-page.ts`, `lib/one-language.ts`, `lib/address.ts`, `lib/moved.ts` and the route `app/[locale]/products/[handle]` |
| Shows a collection or a category with its content and its products | `components/listing-page.tsx`, `components/listing-content.tsx`, `components/product-cards.tsx`, `lib/listings.ts`, `lib/one-language.ts`, `lib/address.ts`, `lib/moved.ts` and the routes `collections/[handle]` and `categories/[handle]` in `app/[locale]` |
| Has a blog | `lib/blog.ts`, `lib/day.ts`, `lib/address.ts`, `components/blog-page.tsx`, `components/post-list.tsx`, `components/post-facts.tsx`, `components/post-content.tsx`, `components/category-content.tsx`, `lib/moved.ts` and the routes in `app/[locale]/blog` |
| Shows the editor's preview | `app/preview`, `components/editor-connection.tsx`, `proxy.ts`, `incomingRequests` of `next.config.ts`, which keeps the token out of the log of `next dev`, and the files for pages, products, collections, categories and the blog. Take out of `app/preview/[locale]/page.tsx` what you leave out, and the blog out of `lib/content.ts` too |
| Drops [the cache](#cached-pages) after a change | `app/api/revalidate/route.ts`, the setting `isrFlushToDisk` of `next.config.ts`, and the subscriber in the store |

`team.tsx` and `testimonial.tsx` are for the test store's own blocks: leave them out, and take them out of `blocks.tsx`. `lib/shops.ts`, the two components that begin with `shop-` and the routes in `app/[locale]/locations` are for its own content type: leave them out too, and take the shops out of `app/preview/[locale]/page.tsx`, `lib/content.ts` and `lib/versions.ts`, or change them to a type of yours. The styles in `app/globals.css` are only enough to see each block.

What a storefront that is there already changes:

- **Its addresses.** The example has a page at `/about` and a language before it, as in `/de/ueber-uns`. When yours start with something else, such as the country code of Medusa's starter, put the routes below that part. In the plugin's options, that part belongs in the `url` of [`storefronts`](../plugin/README.md#storefronts), and [`paths`](../plugin/README.md#paths) have only what comes after it. In the code, put it before every link in `linksIn` of `lib/languages.ts`, which now leaves those of the original as they are, in `versionIn` of `lib/versions.ts`, which makes the addresses for search engines and the choice of the language, and before the last two redirects in `components/live-page.tsx`; `proxy.ts` has to take it off before it looks for the language; a redirect from an address at which there is nothing has it from `linksIn`, in `lib/moved.ts`. That one drops what is after a `?` in the address. Ask for it with the whole address too, as is done there with the language, when your old addresses can have that part.
- **Its products.** `lib/products.ts` shows prices of the store's first region. Use your own way to load products, with the visitor's region.
- **Its `proxy.ts`.** Next.js takes only one. Put both parts of the example's into yours: the language, and the preview's headers. Without these, other sites can show the preview in a frame, and its address with the token can leak. Your `matcher` has to leave out `/_next/`, `/api/revalidate` and whatever is in your `public` folder, such as `favicon.ico`, because the proxy would look for a page there. When your preview page is not at `/preview`, change that in `proxy.ts` and in `next.config.ts`.
- **Its headers.** A `Content-Security-Policy` or an `X-Frame-Options` of your own on the preview page can stop the editor from showing it.
