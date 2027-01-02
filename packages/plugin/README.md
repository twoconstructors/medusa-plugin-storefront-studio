# medusa-plugin-storefront-studio

Content pages, a blog, navigation menus, rich product descriptions and site settings for a [Medusa](https://medusajs.com) store: drafts, publishing, history, translations with an address in each language, sales channels with a homepage each, and a Store API to read it all from a storefront.

> **Beta.** Until version 1.0.0, any API can change between versions. What breaks is in [the changelog](../../CHANGELOG.md), and always comes with a new middle number, such as 0.5.0. npm does not install one by itself when your `package.json` has a range such as `^0.4.0`.

This is the reference: every option, screen, route, event and hook. To begin, read the [guide for developers](../../docs/guides/developers.md), from a new store to a live one. The people who write the content have [a guide for editors](../../docs/guides/editors.md).

- **[In the admin](#the-storefront-section):** pages from seven kinds of blocks, [a blog](#the-blog), [menus](#menus-in-the-admin), [redirects](#redirects-in-the-admin), [product descriptions](#product-descriptions), [the content of collections and categories](#collections-and-categories), [site settings](#site-settings), [media](#media) and [messages from visitors](#messages-from-visitors), with [an editor](#the-editor) that translates, previews and publishes.
- **[For your storefront](#read-content-in-a-storefront):** a Store API that returns content as data, and [React components](../storefront/README.md).
- **For your store's code:** [what you can rely on](#public-api), [blocks](#your-own-blocks) and [content types](#your-own-content-types) of your own, [events](#react-to-changes) and [a check before each publish](#check-a-page-before-it-is-published).

## Set up

Install the plugin in your store's backend with `npm install medusa-plugin-storefront-studio`, add it to `medusa-config.ts`, then create its tables with `npx medusa db:migrate`:

```ts
plugins: [
  { resolve: "medusa-plugin-storefront-studio", options: {} },
]
```

It needs Medusa 2.23.0 or later. Its admin screens share packages with Medusa's admin, so that both use the same copy: `@hookform/resolvers`, `@medusajs/dashboard`, `@medusajs/icons`, `@medusajs/js-sdk`, `@medusajs/ui`, `@tanstack/react-query`, `react`, `react-dom`, `react-hook-form`, `react-i18next`, `react-router-dom` and `zod`. When your package manager reports one of them as a missing peer dependency, add it to your store in the version that your `@medusajs/dashboard` has. npm does not report a second, newer copy, which it can install when there is no lockfile: `npm ls react-router-dom @tanstack/react-query react-hook-form` shows it, and the same step removes it.

### Public API

Build on these. Until version 1.0.0 they can change too, but only with a new middle number, and [the changelog](../../CHANGELOG.md) says how:

- **Three entry points:** `medusa-plugin-storefront-studio/blocks` for [your own blocks](#your-own-blocks), `medusa-plugin-storefront-studio/content-types` for [your own content types](#your-own-content-types), and `medusa-plugin-storefront-studio/workflows` for [the workflows](#other-workflows), their [hooks](#check-a-page-before-it-is-published) `validate`, and the names of the events.
- **[The events](#react-to-changes)** and what they have.
- **The options** in this README, what [the template of an email](#emails-about-form-messages) gets, the [Store API](#read-content-in-a-storefront), the [admin API](#manage-content), the messages of [the preview page](#the-preview-page), and [the permission](#roles-and-permissions) `storefront_content`.
- **The module's name,** `storefrontStudio`, to [read a form message](#when-a-message-arrives) with `findFormMessage`.
- **What [`medusa-storefront-studio-react`](../storefront/README.md) exports.**

**Everything else is internal and can change in any version,** also where Node.js lets you import it: every other path of the package, the other methods of the module's service, the database tables, and the admin's screens and their styles. If you need something that is not in the list, [open an issue](https://github.com/twoconstructors/medusa-plugin-storefront-studio/issues).

### File storage

The [images](#images) that you upload are in Medusa's own file storage. Its default one is a folder on the server that a new production build empties, so a live store needs [another file provider](https://docs.medusajs.com/resources/infrastructure-modules/file), such as S3. Set it up before you upload the first image: the plugin does not move files, and the address of an image stays as it was stored.

### Languages

A page can be translated into the languages of your store, which you choose in Medusa under Settings → Store. Two options help with that. Neither is required, and a malformed one stops the server with a message that names it:

```ts
options: {
  defaultLocale: "en-US",
  extraLocales: [{ code: "lv-LV", name: "Latvian (Latvia)" }],
}
```

- **`defaultLocale`** is the language that you write the original texts in. The Store API names the original with it in `alternates`, for your language switcher and `hreflang` tags.
- **`extraLocales`** adds languages that Medusa's own list does not have, such as Latvian and Estonian. The plugin adds them when the server starts, and you then choose them like any other. A language that is in the list already keeps its name, and taking one out of the option does not remove it from Medusa.

### Storefronts

A storefront can show a draft before it is published, beside the form in [the editor](#the-editor). It gets the draft with [a short-lived token](#preview-a-draft), and needs [a preview page](#the-preview-page) for that. Name each storefront that has one. The option also says where [published pages](#the-storefront-section) can be opened: a homepage at the storefront's `url`, any other page at `url` and [`paths.page`](#paths), a product at `url` and `product_path`, and a collection or a category at `url` and [its path](#paths). Without this option there is no preview and no link to a published page or a product, and everything else works:

```ts
options: {
  storefronts: [
    {
      name: "Baltic Linen",
      url: "https://balticlinen.example/lv",
      sales_channel_ids: ["sc_01…"],
      preview_path: "/preview",
      product_path: "/products/:handle",
    },
  ],
}
```

- **`name`** is what editors choose it by.
- **`url`** is where the storefront's pages begin. It starts with `https://` or `http://` and can have a path, such as a country code, but no query, hash or login. A slash at its end is dropped.
- **`sales_channel_ids`** are the channels that the storefront shows, the same as those of its publishable key. Leave it out when it shows all of them.
- **`preview_path`** is where its preview page is, below `url`. It is `/preview` when you leave it out.
- **`product_path`** is where its page of a product is, below `url`, with `:handle` in the place of the product's handle. No other placeholder is allowed, such as `:country` or `[country]`. It is [`paths.product`](#paths) when you leave it out.

A malformed or misspelt key stops the server with a message that names it.

The editor shows the storefront in a frame that cannot replace the admin, send forms or open windows. This protects the admin only from a storefront with another origin, which is its scheme, host and port together. A storefront on the admin's own origin can reach the admin, so name one there only if you trust its code as much as the admin's.

#### The preview page

The editor opens the page at `url` and `preview_path` in a frame, with `type`, `id` and `token` in the query. [`medusa-storefront-studio-react`](../storefront/README.md#the-preview-page) connects a React storefront to the editor, and [`apps/storefront`](../../apps/storefront) is a complete example for Next.js. The page has to:

- **fetch [the draft](#preview-a-draft) on its server,** with the `id` and the `token`, and render it like a published page. When the token is refused, it still has to connect to the editor, which can then send a new one;
- **send three headers:** `Content-Security-Policy: frame-ancestors https://admin.example.com`, with the address of your Medusa admin, so that the admin can show the page in a frame and nobody else can; `Referrer-Policy: no-referrer`, because the page's address has the token; and `X-Robots-Tag: noindex`. It must not be cached either;
- **talk to the editor** with `postMessage`. Every message is `{ source: "storefront-studio", type }`. The page sends `ready` to `window.parent`, at the admin's exact address, each time it is loaded. The editor sends `refresh` after a save of the draft or of an image's alt text, and `token`, with a new `token`, before the old one expires. The page then fetches the draft again, without a reload. A page that reloads instead says `ready` again each time, and the editor stops answering that after three times in a minute. The page has to check that a message comes from the admin's address and from `window.parent`.

### Paths

A link can lead to a page, a post or a category of [the blog](#the-blog), an entry of [your store's own types](#your-own-content-types), a product, a collection or a category instead of an address. The Store API returns where that is now, so a link follows a page to its new address. Say where your storefront has each of them, if it is not where these defaults say:

```ts
options: {
  paths: {
    page: "/:slug",
    post: "/blog/:slug",
    post_category: "/blog/categories/:slug",
    product: "/products/:handle",
    collection: "/collections/:handle",
    category: "/categories/:handle",
  },
}
```

Each starts with one slash and has its placeholder at least once, and no other one, such as `:country`: your storefront adds what is in front of every address. Leave out those that are right. A page that is the homepage is always at `/`. A [content type of your own](#your-own-content-types) has its path in its definition.

### Menus

A storefront has a menu in each of its places. Without the option `menus` these are `header` and `footer`; with it, they are what you list:

```ts
menus: [
  { role: "header", name: "Header" },
  { role: "help", name: "Help pages" },
],
```

`role` is what the storefront asks for: up to 50 lower-case letters, digits, `-` and `_`, starting with a letter. `name` is what an editor sees. When you take a place out, its menus stay and are still served until someone deletes them, but no new one can be made.

### Emails about form messages

Every message from a [Contact form](#post-storecontentformsentry_idblock_id) is stored. To get an email about each one too, name an address:

```ts
options: {
  forms: { notifications: { to: "hello@balticlinen.example" } },
}
```

Medusa needs [a notification provider](https://docs.medusajs.com/resources/infrastructure-modules/notification) for the channel `email`, such as SendGrid. Without one, or when it fails, the message is still stored, and the server's log says that no email was sent. It does not repeat the provider's own error, which can quote the message.

- **The email has the whole message,** in English around the visitor's words. The provider gets a finished subject, text and HTML as the notification's `content`. Medusa itself keeps only ids and the page's title of it, so nothing of a message stays in Medusa when you delete it. The email in your mailbox does.
- **`template`** is for a provider that cannot do without the name of a template. It is `storefront-studio-form-message` when you leave it out. The template gets `form_message_id`, `entry_id`, `entry_title`, `locale` and `sales_channel_id`, and not the message.

Until 0.4.0, this was an option of its own, `formNotifications: { to, template }`. That name still works. With both names, the server stops with a message.

Each message sends an email, so [the limit of a form](#the-limit-of-a-form) is also one for the mailbox.

For anything else, such as an address for each sales channel, leave `notifications` out and write a subscriber for [the event](#when-a-message-arrives).

### The limit of a form

Each Contact form takes at most 60 messages in an hour, whoever sends them. Another number suits a shop that gets more, and `0` is for no limit:

```ts
options: {
  forms: { maxPerHour: 200 },
}
```

Over the limit, a message is refused and not stored, [the route](#post-storecontentformsentry_idblock_id) answers with a `429`, and the server's log says so. The hour is always the last 60 minutes, and a message that an admin deletes does not count any more.

The limit protects your database and your mailbox. It does not tell one visitor from another, so a script can use it up and keep real visitors out for that time. A limit for each visitor's address belongs in front of your server, in a proxy or your hosting service. A captcha goes into [a check of your own](#check-a-form-message-before-it-is-stored).

### How long messages are kept

Form messages are personal data, and stay until someone deletes them. To have the old ones deleted by themselves, say after how many days:

```ts
options: {
  forms: { keepDays: 365 },
}
```

**This is permanent, and holds for the messages that you have already:** the first run deletes all that are older. A scheduled job of Medusa does it once a day, at 3:00 in the time of the server, which has to run then in [the worker mode](https://docs.medusajs.com/learn/production/worker-mode) `shared`, which is the default, or `worker`. What a run misses, the next one deletes. Above the list, the admin says how long messages are kept. An email that you got about a message stays in your mailbox.

### Newer versions

[Site settings](#site-settings) says whether npm has a newer version of the plugin. For that, your server asks `registry.npmjs.org` when someone opens that screen, at most once a day, or again after a restart. Each server process asks for itself. It sends the name of the package and nothing about your store. To switch that off:

```ts
options: { updateCheck: false }
```

The screen then has only the installed version and the changelog. When npm does not answer, it has what npm said last, if anything.

### Your own blocks

A block of your own has a model in a module of your store and a definition in the plugin's options. The definition gives it a form in [the editor](#the-editor) and the checks on the server, so it needs no admin code. It is translated, previewed, published and returned by the Store API like the plugin's own blocks. This guide makes a Testimonial, a quote with a name and a photo.

[The example store](../../apps/store/src/modules/blocks) has this block, and a Team with a list of members. [The example storefront](../../apps/storefront/components) has a component for both.

#### 1. Write the model

`blockColumns` adds the columns that every block needs, and takes the prefix of the block's ids:

```ts
// src/modules/blocks/models/testimonial.ts
import { model } from "@medusajs/framework/utils"
import { blockColumns } from "medusa-plugin-storefront-studio/blocks"

export const Testimonial = model
  .define("testimonial", {
    ...blockColumns("testi"),
    quote: model.text().translatable(),
    author: model.text().translatable().default(""),
    photo: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])
```

Mark a text, an image and a link `translatable()` now if visitors should see them in their language: [doing it later](#add-a-translatable-field-later) takes a script. An optional one needs `.default("")`.

- **A model's name and its id prefix** must be its own in the whole store, or Medusa's cache and its translations mix the two models up. A prefix has only lower-case letters and digits. One that a model of the plugin or of another of your blocks has stops the server. One that a model of Medusa or of another module has, such as the name `product` or the prefix `prod`, is only logged as an error when the server has started, so look in the log after you add a block. A module that does not tell Medusa its names or prefixes is not checked.
- **A column that has no field** in the definition needs `.nullable()` or a `.default()`, and a `belongsTo` relation needs `.nullable()`, because nothing fills them in.

#### 2. Add it to a module

Put the model in [a module](https://docs.medusajs.com/learn/fundamentals/modules) of your store, here `blocks`, in a file directly in the module's folder `models`. Medusa looks for models only there: it skips subfolders and files with the name `index`. The module's service names every model of your blocks and their lists:

```ts
// src/modules/blocks/service.ts
import { MedusaService } from "@medusajs/framework/utils"
import { Testimonial } from "./models/testimonial"

export default class BlocksService extends MedusaService({ Testimonial }) {}

// src/modules/blocks/index.ts
import { Module } from "@medusajs/framework/utils"
import BlocksService from "./service"

export default Module("blocks", { service: BlocksService })

// medusa-config.ts
modules: [{ resolve: "./src/modules/blocks" }],
```

The plugin reads and writes the blocks of all pages through that module, so a model that is missing in the folder or in the service stops the server.

#### 3. Create its table

```sh
npx medusa db:generate blocks
npx medusa db:migrate
```

The first command writes the migration, which belongs in your repository. The second one runs it, here and on every server.

#### 4. Register the block

Add the definition to the plugin's options in `medusa-config.ts`:

```ts
import { defineBlock, field } from "medusa-plugin-storefront-studio/blocks"
import { Testimonial } from "./src/modules/blocks/models/testimonial"

// in the plugin's options
blocks: [
  defineBlock({
    type: "testimonial",
    label: "Testimonial",
    description: "A quote with a name and photo",
    module: "blocks",
    model: Testimonial,
    fields: {
      quote: field.textarea({ required: true }),
      author: field.text({ label: "Name" }),
      photo: field.image(),
    },
  }),
],
```

- **`type`** is what the block is called in the API. It has lower-case letters, digits and underscores, and cannot be that of one of the plugin's own blocks.
- **`label` and `description`** are what editors see. The description can be left out.
- **`module`** is the name of the module with the model. It has to use the store's own database.
- **`fields`** are in the order of the form. Each has the name of its column, and a label that is made from the name unless you give one.
- **`together`** can name groups of fields that must be all filled in or all empty to publish, as `[["button_label", "button_link"]]`.

| Field | Column |
| --- | --- |
| `field.text()`, `field.textarea()`, `field.richText()`, `field.image()`, `field.link()` | `model.text()`, with `.translatable()` when it can be translated |
| `field.select({ options })`, `field.collection()` | `model.text()` |
| `field.date()` | `model.text()`. It is a day without a time, stored as `2027-01-31` |
| `field.products()` | None: the plugin keeps the products of live content in a table of its own. A column with the field's name stops the server |
| `field.number({ min, max, default })` | `model.number()` |
| `field.boolean()` | `model.boolean()` |
| `field.list({ itemLabel, model, fields })` | None: its items have a model of their own |

A wrong definition stops the server with a message that names it. When it starts, the block is under **Your blocks** in the editor's drawer. All blocks of your own have the same icon and drawing there, so the description tells them apart.

The model of a list's items is in the same module, and has `itemColumns` in place of `blockColumns`:

```ts
export const TeamMember = model
  .define("team_member", {
    ...itemColumns("teammember"),
    name: model.text().translatable(),
  })
  .indexes([{ on: ["entry_id"] }])

// in the fields of the block
members: field.list({
  itemLabel: "Member",
  model: TeamMember,
  fields: { name: field.text({ required: true }) },
}),
```

When a page is published, taken offline or deleted, the module's own model events are sent, such as `blocks.testimonial.created`. Do not write these tables yourself: the next publish replaces what is in them.

#### 5. Render it in your storefront

A block without a component is left out of the page, also in the preview. With `medusa-storefront-studio-react`, write a component for its `fields` and add it under the block's type:

```tsx
import { ContentBlocks, type Block, type Image } from "medusa-storefront-studio-react"

type TestimonialFields = { quote: string; author: string; photo: Image | null }

const Testimonial = ({ fields }: Block<TestimonialFields>) => (
  <figure>
    <blockquote>{fields.quote}</blockquote>
    <figcaption>{fields.author}</figcaption>
  </figure>
)

<ContentBlocks blocks={entry.blocks} components={{ testimonial: Testimonial }} />
```

[Its README](../storefront/README.md#your-stores-own-blocks) has the type of each kind of field. A storefront without React reads the same `fields` from [the Store API](#read-content-in-a-storefront).

#### Add a translatable field later

A new field needs its column in the model, its line in the definition and a migration. Give the column a default, because there are rows already:

```ts
company: model.text().translatable().default(""),
```

Medusa stores once which fields of a table can be translated, when it first sees the table. So a translatable field that comes later also needs a script, or visitors get its original in every language, although the editor saves the translations. Add it in the same change:

```ts
// src/migration-scripts/translate-testimonial-company.ts
import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

export default async function translateTestimonialCompany({
  container,
}: {
  container: MedusaContainer
}) {
  const translation = container.resolve(Modules.TRANSLATION)
  // By the name of the model, which for a list is that of its items.
  const [settings] = await translation.listTranslationSettings({
    entity_type: "testimonial",
  })
  // Without settings, the next start stores all fields of the model.
  if (settings && !settings.fields.includes("company")) {
    await translation.updateTranslationSettings({
      id: settings.id,
      entity_type: settings.entity_type,
      fields: [...settings.fields, "company"],
    })
  }
}
```

`npx medusa db:migrate` runs it after the migrations, once in each database. Medusa remembers a script by the name of its file alone, so give it one that no other script in your store or its plugins has.

#### Switch off, change or remove a block

`disabledBlocks` in the plugin's options switches blocks off, the plugin's own or yours, by their `type`:

```ts
disabledBlocks: ["call_to_action"],
```

Nobody can add such a block any more, also not by duplicating one. The ones on pages stay: they can be edited, moved, translated and published, a page can be duplicated with them, and visitors see them. A type that does not exist stops the server.

**Before you change a block that is in use:**

- **Add a field rather than change the kind of one.** A value of another kind, such as a text in a field that is a list of products now, does not fit, and an editor has to replace it on each page.
- **Give a block that needs another table a new type,** and switch the old one off. Do not give the same type another model, and do not rename its model or that of its list. Medusa keeps translations under the name of the model, so visitors would get the original in every language, and the next publish of each translated page would be refused with `changed_in_medusa`.

When you change or remove a definition, nothing that editors wrote is lost. Images are the exception: one that only a block or a field that is gone uses no longer counts as used, so someone can delete it for good. What a page has already and the definition no longer allows can stay in its draft, but it cannot be added or changed:

| What changed | Saving | Publishing | Your storefront |
| --- | --- | --- | --- |
| The block is gone | Keeps it, with a warning | Is refused until the block is removed | Does not get the block |
| A field is gone | Keeps its value, with a warning | Goes through without the field | Does not get the field |
| A value does not fit its field any more, such as a text in a field that is a link now | Keeps it, with a warning | Is refused until the value is changed | Gets an empty value |

The editor shows all of it, to copy, replace or take out ([the editor](#the-editor)). Restoring a version works like saving. A duplicate leaves out blocks and lists that are gone. When you bring the definition back, everything that was kept works again. If its model was gone too, Medusa has switched its translations off: switch them on again in Medusa's translation settings.

**Before you bring a definition back,** look for pages that lost the block in the meantime. The plugin cannot reach the table of a block that is gone, so a publish without the block leaves its rows there. Once the definition is back, visitors see those blocks again until the page is published again. Delete the rows of these pages from the block's table, from those of its lists, and from `storefront_studio_product_in_entry` by their `reference_id`, which is the id of the block or the item, before the server starts with the definition. Otherwise publish the pages right after it: a publish before it does not help. A value that was taken out of a field while the field was gone shows again in the same way.

For the same reason, the rows would stay after you remove a definition for good. **To retire a block safely:**

1. Name it in `disabledBlocks`, so that nobody adds it any more.
2. Take it off your pages and publish them. While a live page has it, its table has a row with the `entry_id` of that page.
3. When the table is empty, remove the definition, and then the component from your storefront.
4. Remove the model from the module, and create and run the migration that drops the table.

An earlier version of a page still has the block. After restoring one, the editor says that the block is gone, and it has to be removed before the page can be published.

### Your own content types

Beside pages, a store can have entries of other types, such as shop locations, events or recipes. A content type of your own has a model in a module of your store and a definition in the plugin's options, as [a block of your own](#your-own-blocks) has. It then has a list and [an editor](#the-editor) under **Your content** in the Storefront section, with drafts, history, translations, sales channels and a preview, routes in the Store API, and links that lead to its entries. This guide makes shop locations.

[The example store](../../apps/store/src/modules/locations) has this type, and [the example storefront](../../apps/storefront) has its pages.

#### 1. Write the model

`entryColumns` adds the columns that every type needs, and takes the prefix of the ids:

```ts
// src/modules/locations/models/shop-location.ts
import { model } from "@medusajs/framework/utils"
import { entryColumns } from "medusa-plugin-storefront-studio/content-types"

export const ShopLocation = model
  .define("shop_location", {
    ...entryColumns("shoploc"),
    address: model.text().translatable(),
    photo: model.text().translatable().default(""),
    opened_on: model.text().default(""),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
```

The title, the address of the page, the sales channels and the languages are the plugin's, so they have no column here. The model of a list's items has `entryItemColumns` in place of `entryColumns`, and an index on `entry_id` that is not unique.

What [the guide for blocks](#1-write-the-model) says of `translatable()`, `.default("")`, names, prefixes and columns without a field goes for a content type too, and so do its steps for [the module](#2-add-it-to-a-module) and [the table](#3-create-its-table).

#### 2. Register the type

```ts
import {
  defineContentType,
  field,
} from "medusa-plugin-storefront-studio/content-types"
import { ShopLocation } from "./src/modules/locations/models/shop-location"

// in the plugin's options
contentTypes: [
  defineContentType({
    type: "shop_location",
    label: "Shop location",
    plural: "Shop locations",
    path: "/locations/:slug",
    module: "locations",
    model: ShopLocation,
    fields: {
      address: field.textarea({ label: "Street address", required: true }),
      photo: field.image(),
      opened_on: field.date({ label: "Open since" }),
    },
  }),
],
```

- **`type`** is what the type is called in the API, in links and in the admin's addresses. Never change it. It starts with a lower-case letter and has only those, digits and underscores. It cannot be one of the plugin's own types, `collection` or `category`, which the plugin keeps for itself, or `address`, `heading`, `http`, `https`, `mailto` or `tel`.
- **`label` and `plural`** are what editors call one entry and several.
- **`path`** is where your storefront has the page of an entry, in the form of [the option `paths`](#paths) and with `:slug`. No other content can have the same one.
- **`fields`** are [those of a block](#4-register-the-block). `{}` is enough for a type with a title and blocks only.
- **`hasBlocks: false`** makes a type without blocks. With blocks is the default.
- **`module`, `model` and `together`** are as for a block.

The fields are under **Content** in the editor, above the blocks. Only four names have another place: `seo_title`, `seo_description`, `seo_image` and `hide_from_search` are under **Settings**, as those of a page. Give a type these fields when your storefront uses them, and the same code can write the metadata of both. [The example's config](../../apps/store/medusa-config.ts) has them.

A wrong definition stops the server with a message that names it.

#### 3. Show it in your storefront

[`GET /store/content/entries/shop_location/:slug`](#get-storecontententriestypeslug) returns one entry and [`GET /store/content/entries/shop_location`](#get-storecontententriestype) the list, with the fields of your definition under `fields`. The list comes with the last published first, and cannot be filtered or sorted by your fields. The preview page gets entries of this type too: [what it reads](#preview-a-draft) has the `type`. With React, [its README](../storefront/README.md#your-stores-own-content-types) has the types.

#### Change or remove a type

A field of a type can be added, changed and removed [as that of a block](#switch-off-change-or-remove-a-block), also with the script for [a translatable field](#add-a-translatable-field-later) that comes later.

When a type that had blocks gets `hasBlocks: false`, the blocks of its entries stay in the draft until an editor takes them out, and the entry cannot be published before. Your storefront does not get them any more, at once.

When a type's definition is gone, its entries stay stored, and work again when it comes back. If its model was gone too, switch its translations on again in Medusa's translation settings. Until then they are not in the admin and not in the Store API, and a link to one leads nowhere. **To remove a type for good,** delete its entries first, and then the definition, the model and the table: without the definition, the plugin cannot reach the table.

## The Storefront section

Medusa's menu gets one item, **Storefront**, which has a menu of its own with **Pages**, [**Menus**](#menus-in-the-admin), [**Redirects**](#redirects-in-the-admin), [**Posts** and **Categories**](#the-blog), [**Media**](#media), [**Form messages**](#messages-from-visitors), [**Product descriptions**](#product-descriptions) and [**Site settings**](#site-settings). It opens the list of all pages at `/app/storefront/pages`, with each page's address, status, translations, sales channels and last edit. The channels are left out in a store that has only one, and the translations in one without other languages. Titles, addresses, translations and channels are those of the draft.

- **Translations** says "All ready", "1 of 2 ready" or "Not started", over the languages that are on for the page. A language is ready when no text is missing or out of date. Point at it, tap it or go to it with the keyboard to read which languages need work: how many of their texts are missing or out of date, or that they are not started. A page that is off in every language has nothing left to translate, so it says "All ready".
- **On a phone,** a page has its title and its status, and its translations only when they need work. Tap it to open it, tap the translations to read which languages need work, or tap the three dots for its menu. The number of results is shown only when the list has more than one page. The button at the top opens the menu with the sections. In a window that is too narrow for all columns, the list scrolls sideways.
- **Find pages** by searching their titles and addresses, by filtering on status, translations, sales channel and dates, and by sorting. "Incomplete" finds the pages between "All ready" and "Not started". All of it is in the address, so you can bookmark a list.
- **A page with a schedule** has the status "Scheduled", and the time below it. "Schedule failed" means that it was refused at its time. Both can be filtered on, and the other filters leave these pages out. A page that only goes offline by itself stays "Published", with that time.
- **Create,** or a click on a title, opens [the editor](#the-editor).
- **Open live page** opens a published page in a new tab, as visitors see it: at its live address, on the first of your [storefronts](#storefronts) that shows one of its live sales channels. A change that is not published yet makes no difference. When the page is not published, or no storefront shows it, the menu says so.
- **Duplicate** makes a new draft with the same content and a free address.
- **Set as homepage** chooses where a published page is the homepage: by default, or only in some sales channels. The dialog says what each of them shows now. The change is live at once. Untick a channel to give it the default homepage back. A page can be the default only when it is published in all sales channels, and the default can only be replaced.
- **Unpublish** takes a page offline, at once or at a time that you choose, and keeps its draft and history.
- **Delete** removes a page for good, after you type its title.

A homepage has a house beside its title that names its sales channels. It can be neither unpublished nor deleted until another page has taken its place; the menu says so.

[Content types of your store](#your-own-content-types) are in the menu under **Your content**. Each has a list like that of the pages, with everything above but the homepage.

The texts are in English.

### Roles and permissions

In a store without Medusa's roles, every admin user can do everything here. In a store with them, a user's role needs the permission `storefront_content` for pages, the blog, your own content types, menus, redirects, site settings, and what describes a product, a collection or a category:

| Permission | Allows |
| --- | --- |
| `storefront_content:read` | To open the content, its preview and its history |
| `storefront_content:create` | To duplicate content, add a redirect, and begin something new, which needs `update` too |
| `storefront_content:update` | To change, publish, schedule, unpublish and restore content, and to choose the homepage |
| `storefront_content:delete` | To delete content and redirects. Without it, the redirects have no checkboxes |

An import of redirects needs `create` and `update`. Images need Medusa's permissions for files, and form messages those for customers. The names of products, collections, categories and sales channels need Medusa's permissions to read those.

**To set it up,** run `npx medusa db:migrate`, which adds the four permissions. A store that gets roles later runs it again then. After that, add the permissions to your roles in Medusa's settings. Medusa's super admin has them all after the migration. Load the admin again to see the change.

**Not tried with real roles yet.** Medusa starts its roles only with a licence key, which we do not have, so this was tested with stand-ins for them. Try it in a copy of your store before you update the live one. If the four permissions are not in Medusa's settings after the migration, add them by hand:

```bash
npx medusa exec ./node_modules/medusa-plugin-storefront-studio/.medusa/server/src/migration-scripts/storefront-studio-content-policies.js
```

It adds only those that are missing, and is safe to run again. Then add them to your roles and load the admin again. If someone still cannot open the content, please [open an issue](https://github.com/twoconstructors/medusa-plugin-storefront-studio/issues).

Without `read`, the sections of content are not in the menu, and their addresses say "Access denied". Without the others, the buttons for them are disabled and say which permission is missing, and without `update` an editor can only be read. A user who may only see images or form messages still finds them under **Storefront**. To translate the alt text of an image, a role needs `storefront_content:read` as well. A role that may see images also sees the titles of the content that uses them, also of drafts.

### The blog

**Posts** and **Categories** are in the menu under **Blog**. Both have a list like that of the pages, and are written in [the editor](#the-editor) with drafts, translations, sales channels, the preview and history. There is nothing to set up: a store without a blog leaves both lists empty.

- **A post** has an excerpt, a cover image, an author, a date and any number of categories, and blocks as a page has.
- **The date** is filled in when the post is first published, with the day on which the editor does it, and can be changed. If you empty it later, the next publish brings back the one that was published last. The list and your storefront have the newest date first. A date in the future does not delay a publish. A copy of a post has no date.
- **A category** has a name, an address and a description, and no blocks. Categories have no levels, and nothing to do with Medusa's categories of products. Their list says how many posts each has, drafts included, and leads to them.
- **When a category is renamed, unpublished or deleted,** its posts show that at once and need no new publish. They stay live. A post whose draft still names a category that was deleted shows it as such in the editor, and is published without it.

Your storefront needs a page for a post, one for a category and a list: [the fields](#the-fields-of-the-blog), [the list](#a-list-of-posts) and [the option `paths`](#paths) say what they get. [With React](../storefront/README.md#a-blog), the types and an example are there.

### Product descriptions

**Product descriptions**, at `/app/storefront/products`, lists all products of your Medusa store, the last created first. Each has Medusa's plain description beside the status, the translations and the last edit of its rich one, or "None yet".

- **Find products** by Medusa's own search, by filtering on the status of the rich description, and by sorting on the product's title or creation. All of it is in the address, so you can bookmark a list.
- **Write description,** in a product's menu, begins the rich description with Medusa's plain text and its translations, and opens the editor. From then on, click the product's name, or **Edit** in its menu.
- **Open on storefront,** in a product's menu, opens its page in a new tab, on the first of your [storefronts](#storefronts) that shows one of its sales channels. It works without a rich description too. When the product is not published in Medusa, no storefront shows it, or the user may not read sales channels in Medusa, the menu says so.
- **Unpublish** takes the rich description offline and keeps its draft and history. Visitors get Medusa's plain description instead.
- **Delete** removes the rich description for good, after you type the product's name. The product stays.

**On a product's own page in Medusa,** the section **Storefront description** shows the status of the rich description, the start of its text, its blocks, its translations, and who edited it when. **Edit** opens the editor, and closing that leads back to the product's page, or to the list when the product is gone or the description was deleted before the editor could load it. When there is no rich description yet, **Write description** begins one there. The section is at the bottom of the page. Like the other parts of the page, it can be moved with Medusa's own means of arranging it.

In a store with Medusa's roles, a user needs Medusa's permission to read products, and [`storefront_content:read`](#roles-and-permissions), to see the list and the section.

A description opens in [the editor](#the-editor) of the pages, with these differences:

- **The product** is named above the form. Its name, price, photos, address and sales channels stay in Medusa, and **Open product** opens it there in a new tab.
- **The description** is a rich text that is required to publish. Blocks below it are optional, and your storefront shows them below the product.
- **There is no Settings tab.** Switch languages in the summary that **Publish** opens, also when nothing else has changed since the last publish. A language that is off shows Medusa's plain description.
- **The preview** shows the product's page on the storefronts that show one of its sales channels. A product that is not published in Medusa is shown without its name, price and photos. Its description can be published already, and visitors see it once the product is published.
- **When the product is deleted** in Medusa, its description is too. The editor says so if it is open, and the texts can still be copied.

### Collections and categories

**On Medusa's own page of a collection or a product category,** the section **Storefront content** is what **Storefront description** is on a product's: it shows the status, the start of the text, the blocks, the translations, and who edited it when. **Add content** begins it, for a category with Medusa's plain description and its translations, and **Edit** opens the editor. Closing that leads back to the page, or to Medusa's list when the collection or the category is gone or its content was deleted before the editor could load it. There is no list of them in the Storefront section, so the menu beside **Edit** has **Unpublish**, which keeps the draft and the history, and **Delete**, which asks for the name first.

The editor is the one of [a product's description](#product-descriptions), with these differences:

- **The text is optional,** and so are the blocks. Your storefront shows both with the products of the collection or the category.
- **The preview** is on every storefront, because Medusa gives a collection and a category no sales channels. Its address comes from [`paths`](#paths).
- **A category that is not active or is internal,** or is below one that is, can have its content published already. The form says so, and visitors see it once they can see the category.

In a store with Medusa's roles, a user needs Medusa's permission to read collections or categories, and [`storefront_content:read`](#roles-and-permissions), to see the section.

### Menus in the admin

**Menus**, at `/app/storefront/menus`, lists the menus of your storefront with their place, the sales channels that use them, how many items they have, their status and their translations. The channels are left out in a store that has only one.

- **Create** makes a menu for one of the [places](#menus) of your storefront. Its name is only shown in the admin. It starts empty, or as a copy of another menu with its translations. Visitors see it once you publish it.
- **Used by** says who gets the menu: all sales channels that have none of their own in the place, or one channel. A place has one menu for each, so what is taken cannot be chosen, and says which menu has it. A channel's own menu takes over from the default one with its first publish.
- **Delete,** in a menu's menu, first says what visitors have in its place then: the default menu, or none. It is for good, with the translations and all earlier versions.

Click a menu's name to open it. The page shows its place, who uses it and its items. It saves itself, and visitors see nothing of it until you publish. <kbd>Ctrl</kbd> or <kbd>⌘</kbd> with <kbd>Z</kbd> undoes a change, and with <kbd>Shift</kbd> too, redoes it.

- **Add item** asks what the item leads to: a page, a product, a collection, a product category, a web address, or nothing for a heading. Leave the label empty to use the name of what it leads to, in each language. **Save** in the drawer puts the item at the end of the menu. The pencil of a row opens it again.
- **To move an item,** drag it up or down, and to the right to put it under the item above, up to three levels. What is under it goes along. With the keyboard, press <kbd>Space</kbd> on its handle, move it with the arrow keys and press <kbd>Space</kbd> again, or press <kbd>Alt</kbd> with an arrow key. The three dots at the end of a row have the same steps, and **Remove**, which takes out everything under the item too.
- **"Hidden"** in a row says why visitors do not get the item: what it leads to is not published, switched off in the language, not in a sales channel, or deleted, or the item above is hidden. It comes back by itself when that changes. Only an item whose target is deleted stops a publish.
- **The language** is chosen at the top, in a store that has more than one. Open an item to translate its label, or to give it another link there. It is saved as you type, and shows what visitors see in every language. A text that was changed in Medusa has its two versions to choose from. Add, move and remove items in the original.
- **Publish** opens a summary of what is different first, with a switch for each language. A language that is off shows the original menu.
- **Rename**, **History** and **Delete** are in the menu at the top. History works as for [site settings](#site-settings).

### Redirects in the admin

**Redirects**, at `/app/storefront/redirects`, lists the addresses of an earlier shop or website, and where visitors who open them are sent. The addresses that a page had before are not in it: those work by themselves. Your storefront has to [ask for redirects](#get-storecontentredirects).

- **Create** takes the old address, also as a whole link, and what it leads to: a page, a product, a collection, a category, other content, or a web address. In a store with several sales channels, it can be for one of them. **What visitors get** shows both addresses on your storefront. A redirect counts as soon as it is saved.
- **"Page is live here"** means that visitors see what is live at the old address, and not the redirect. The drawer says what it is, also before you save. **"Target is offline"** means that visitors cannot see what the redirect leads to, so they get your "not found" page. You can prepare such a redirect before a page goes live: the drawer marks drafts in its list, and says so once one is chosen. Both end by themselves when that changes. "Page is live in some channels" is for a redirect for all channels that only some visitors miss.
- **Import** reads a CSV file with the old address, where it leads and, if it is for only one, the sales channel. It first says how many redirects are added, how many change and which lines are left out, and why. Nothing changes before you click **Import** in the drawer. There is a template to start from.

### Site settings

**Site settings**, at `/app/storefront/settings`, has what every page of your storefront shares: the name, the logo and the text of the footer, the contact details, an announcement, the social links, and the texts and the image for search engines and shared links that a page without its own gets. Your storefront reads them from [one route](#get-storecontentsettings).

- **Nothing is stored** until the first change. From then on, the form saves itself like [the editor](#the-editor), and visitors see nothing of it until you publish. <kbd>Ctrl</kbd> or <kbd>⌘</kbd> with <kbd>Z</kbd> undoes a change, and with <kbd>Shift</kbd> too, redoes it.
- **Publish** opens a summary of what is different first. Only the name of the site is required, and an address for each social link.
- **Add link** adds a social link. Choose its network, or "Other", and type its address. The bin removes it, and asks first when it has an address.
- **The language** is chosen at the top, in a store that has more than one, and works as in [the editor](#the-editor): each text has its original above it, and one that was changed in Medusa has its two versions to choose from. A social link can have another address in a language. Add and remove links, and choose their network, in the original.
- **To switch a language on or off,** use the summary that **Publish** opens, also when nothing else has changed since the last publish. A language that is off shows the original settings.
- **History,** the clock at the top, lists the published versions. Click one to read what restoring it changes in your draft. **Restore as draft** puts it in the place of the draft, and asks first when the draft has changes that are not published. Visitors see nothing until you publish.

These are the default settings. They apply to every sales channel that has no settings of its own.

**In a store with several sales channels,** a bar above the form says who uses the settings that are open, and **Settings for** chooses others. What you changed is saved first. A channel's own settings have an address of their own, such as `/app/storefront/settings/sfentry_01…`.

- **Add for a channel** gives a sales channel its own settings. They start as a copy of the default ones, with the translations, or empty. Visitors get them when you publish them, and the default ones until then.
- **The two are never mixed.** From its first publish on, the channel uses only its own settings: later changes to the default ones do not reach it, and a field that you leave empty stays empty.
- **To go back to the default settings,** use **Delete these settings** in the menu at the end of the bar. They take over at once. The channel's own are deleted for good, with their translations and their history. The default settings cannot be deleted.
- **When a sales channel is deleted** in Medusa, its settings are too.
- **When your role may not see sales channels,** they are shown without their names, and you cannot add settings for one.

**Below the form** is the installed version of the plugin, whether there is [a newer one](#newer-versions), and a link to the changelog.

### The editor

The editor changes a page's draft, in the original and in the [languages](#languages) of your store. Visitors see nothing of it until the page is published.

- **It saves by itself,** about half a second after you stop typing, and says so at the top. A new page is stored at the first change. When you close the editor, it saves first, and asks only if that fails. When you close the browser tab, the browser asks while something is not saved.
- **The language** is chosen at the top, in a store that has more than one. The list says for each how many texts are missing or out of date, that it is translated, or that it is off for the page. **Content** and **Settings** follow it. Blocks, and the questions of an FAQ, are the same in every language, so they are added, moved, duplicated and removed in the original. What is not a text, a link or an image is chosen there too, such as the side that an image is on and the products of a grid. A country is part of a language's name only where your store has the same language twice.
- **In a language,** each text has its original above it and says whether it is translated, missing or out of date. What is missing shows in the original on your storefront. **Next missing** leads to the next text without a translation, also in a closed block, in a closed question and under **Settings**. Emptying a translation removes it. A link and an image are the same as in the original until you choose **Change**, and count as neither missing nor out of date.
- **When you change an original,** its translations are out of date, but stay live with the next publish. The language shows the new wording and the old one. Change the translation, or click **Still correct** to keep it.
- **A text that was changed in Medusa,** under Settings → Translations, is live already but not in the draft. The editor counts these texts above the form, and **Next change** leads from one to the next. In place of its field, each shows the text **In this draft** and the one that is **Live now**. **Keep the draft** puts the draft's text in the place of Medusa's with the next publish, and **Use the live text** takes Medusa's into the draft, as a translation of the original as it is now. An image is shown with its picture and its name. What is not valid, such as broken rich text, an unsafe link or an image that does not exist, cannot be taken. The page can be published when all of them are settled, also those in a language that your store does not have any more: the original shows these above its form.
- **An entry of [your store's own types](#your-own-content-types)** has its fields between the title and the blocks, and a list among them works like the questions of an FAQ. Everything else is as for a page.
- **The address** is below the title and follows it until you change it yourself or the page is published. From the first publish on, it is under **Settings**, also when the page is unpublished later. That of a post is there from the start. It can have slashes, such as `/about/team`.
- **Old addresses** are listed there too, once the page has had another one, each in its language. Visitors who open one are sent to the page, if [your storefront asks for it](#get-storecontentredirectstypeslug).
- **Blocks** are listed below the title, each closed with its first text below its name, or with what it needs when it has none. Click it to edit its fields. **Add block** opens a drawer with a small drawing of each block and a search, and puts the new one at the end. The blocks that [your store defines](#your-own-blocks) are under **Your blocks**, and work like the others. A block that is [switched off](#switch-off-change-or-remove-a-block) is not in the drawer and cannot be duplicated, but can be edited where it is.
- **Blocks, questions and chosen products can be dragged,** with the mouse or a finger: a block and a question by the handle at its left, and a product by itself. With the keyboard on it, <kbd>Space</kbd> picks it up, the arrow keys move it, <kbd>Space</kbd> puts it down and <kbd>Escape</kbd> puts it back.
- **A block's menu** duplicates it with its translations, moves it up or down, or removes it. In a store with several languages, **Show in languages** limits it to some of them, and its row then names them. Removing one asks first when it has any content. With the keyboard on the button that opens a block or on its menu button, <kbd>Alt</kbd> with <kbd>↑</kbd> or <kbd>↓</kbd> moves it too.
- **The questions of an FAQ** are rows in its form, up to 100. Click one to open its question and answer. **Add question** adds one at the end. An open row has a menu that moves it up or down, and so does <kbd>Alt</kbd> with <kbd>↑</kbd> or <kbd>↓</kbd> on any row, or dragging it by its dots. The bin of an open row removes it with its translations, and asks first when it has any content. In a language, each row says how many of its texts are missing or out of date.
- **Any other list,** such as the members in a block of your own, works like the questions of an FAQ.
- **When a block was changed in the store's code,** what the page has from before stays until you take it out, and a save never loses it. A block that the store no longer has says so in its row. Open it to copy what is in it; it can be moved and removed, but not edited or duplicated. A field that no longer exists is below the others, with all its texts, **Copy** and **Take out**, and stops no publish. A value that does not fit its field any more is marked there: type or choose another one, or take it out. All of that is in the original, except a text that does not fit in one of your store's languages, which is in that language. Duplicating a block leaves these out.
- **A Product grid** shows chosen products or a collection. Choose which at the top of its form; the other choice is kept, and is there again when you switch back. **Limit** is the most products that visitors see, from 1 to 100.
- **To choose products,** click **Choose products**, or **Edit** when there are some. A drawer lists the products of your Medusa store, with a search, filters and sorting. Tick up to 100. They are added in the order in which you tick them, after those that are there, and a tick stays while you search or turn the page. **Save** puts the choice in the form, and **Cancel** leaves it as it was. Drafts are marked, and can be chosen too: visitors do not see a product until it is published and in the storefront's sales channel.
- **A chosen product's menu,** which opens when you click the product, moves it earlier or later, or removes it. <kbd>Alt</kbd> with <kbd>↑</kbd> or <kbd>↓</kbd> on the product moves it too.
- **A product or a collection that was deleted** in Medusa says so in the form. A deleted product goes from the live page by itself. The page cannot be published until you remove it or choose another one. When the names could not be loaded, or your role may not see them, the form says that instead and keeps the choice.
- **A link of a button** is typed, or chosen with the button beside it: a page, an entry of your store's own types, a product, a collection or a product category, by its name. A chosen one goes along when the address changes, and the field says why visitors do not see it now, such as for a page that is not published.
- **Rich text** has two sizes of headings, bold, italic, bulleted and numbered lists, line breaks and links. Text that you paste keeps these and loses everything else, such as colours, images and unsafe links; a table becomes a line of text for each row. <kbd>Alt</kbd> with <kbd>F10</kbd> goes from the text to its buttons, and the arrow keys go from one to the next.
- **An image** shows its picture, its name and its alt text. **Add image** or **Replace** opens the library of [Media](#media) beside the form, with the same search, filters and sorting. Choose an image and click **Use image**. **Upload** adds new ones there, or drop them on the library; the first of them is then chosen. The bin takes the image off the page and keeps it in the library.
- **The alt text** of the chosen image can be changed there too. It is saved with the image when you click **Use image**, so it is live at once wherever the image is used. In another language, the field still has the original's alt text; translate it in Media.
- **An image that was deleted** shows as "Missing image", for example after an earlier version was restored, and its field and its closed block say so. The page cannot be published until you choose another one or remove it.
- **Settings** has the address of a page that was ever published, the sales channels, and the title, the description and the image for search engines and shared links. The channels are left out in a store that has only one. In another language, it has what that language has of its own: a switch that shows the page there or not, its address, and its texts and image for search engines and sharing. Below them it names what is the same in every language, and a link leads there.
- **An address in another language** is the original's while its field is empty, and the field shows which one that is. When another page has it, the list of languages at the top says **Address in use**, and the other languages have a link to it above the form.
- **A language that is switched off** gives "page not found" for the page, from the next publish on. Its translations are kept, and so is its address: no other page in the same sales channels can have it in that language. A homepage that is off in a language still opens at `/`, in the original.
- **A value that cannot be saved,** such as an address with a space or a link to `example.com` without `https://`, is marked at its field, and at its block while that is closed. The rest is saved without it.
- **Undo and Redo** are above the preview. They take back what was changed since the page was opened, one change at a time, in every tab and language, and lead to where it was. <kbd>Ctrl</kbd> or <kbd>Cmd</kbd> with <kbd>Z</kbd> undoes, and with <kbd>Shift</kbd> too, or <kbd>Ctrl</kbd> with <kbd>Y</kbd>, redoes. An undo changes the draft, also after a publish, and never what is live. What this store no longer allows cannot come back: the editor asks before it is taken out.
- **Publish** saves what is open and opens a summary: what is different from the live version, how far each language is translated, with a switch for each, and the sales channels. **Publish** there makes the page live, and **Cancel** leaves everything as it was. The fields cannot be changed until the publish is done, and a message then says that the page is live. **Open page** in it opens the page in a new tab, on the storefront that the preview is on. The keyboard cannot reach that message while the editor is open; use **Open live page** in the list's menu instead. When the **Publish** button cannot be used, point at it, tap it or go to it with the keyboard to read why: nothing has changed since the last publish, or a change is not saved.
- **To publish later,** choose **At a chosen time** in that summary, and a time at which it goes offline again if you need one. What goes live is the draft as it is then: a note above the form says when, and whether you have changed anything since. **Include changes** schedules the draft again, and **Change time** moves or removes the schedule and keeps its content. When it is refused at its time, the note says why, and the admin gets a notification. Settings and menus can be scheduled too, and never go offline.
- **History** lists the draft and below it every published version, with its time, who published it and **Live now** on the one that is live. Click a version to see it in the preview, in the language and on the storefront that are chosen at the top. **Restore as draft** above the preview puts it in the place of the draft, and asks first when the draft has changes that are not published. Visitors see nothing until you publish. What you did before cannot be undone after that. An image that was deleted since, and what no longer fits a block, are marked at their fields. When the connection is lost meanwhile, nothing can be changed until the editor has found out whether the version was restored.
- **When something is missing or wrong,** nothing is published, and a list above the form has all of it at once. Click an entry to go to its field. A closed block says how many it has, and names a field that is still empty in place of its text. An entry disappears when you change its field. For a text in another language, that changes the language too. What the editor does not show, such as an address in a language that your store does not have any more, cannot be clicked and says where to solve it. A text that was changed in Medusa while the editor was open is listed too, and its entry leads to the choice.
- **An address that another published page has** is marked while you edit, as soon as it is saved, with the name of that page and the sales channels that both are in. The page can be published only with another one. Each language is checked by itself: the German address of one page can be the Latvian one of another. When the original's address is in use in one language only, give the page an address of its own there.
- **When someone else saved the page** in the meantime, nothing is published, and nothing of theirs is overwritten. The editor says who it was and lists your changes that are not saved. Copy the texts that you want to keep, one by one or all at once, and load the other version to go on from there. A rich text is copied without its formatting.
- **Without a connection,** what you typed stays on the screen. The editor says that it is not saved, and tries again by itself until it is. Only when the connection is lost while a new page is being created, it asks you first, because the page may exist already. A publish is never tried again by itself: when its answer was lost, the editor finds out whether the page is live, and otherwise you publish again.
- **When the page was deleted or your login has ended,** the editor says so, and the texts can still be copied. After an ended login, sign in again in another tab and try again.
- **The preview** beside the form shows the draft on your real storefront, as soon as each change is saved, in the language that you edit. It stays where you scrolled to. Above it are the page's address in the original, the widths of a desktop, a tablet and a phone, and buttons that reload it or open it in a new tab. A tab works for 15 minutes. Links in the preview are not followed, and forms are not sent.
- **With several [storefronts](#storefronts),** choose one at the top. It lists those that show one of the draft's sales channels, or one of those that a chosen version was for, and changes only the preview.
- **When there is no preview,** its place says why: no storefront is set up, none shows the page's channels, the page has no blocks yet, or the storefront does not answer, with what to check.
- **On a phone,** the form and the preview are two tabs, and the preview has no address or buttons above it, except **Restore as draft** for a version of the history.
- **When Medusa's translations could not be read,** the editor says so, with **Try again**, because nobody knows then whether a text was changed there. You can go on editing, and a publish still finds out.

### Media

**Media** has the [images](#images) of the library at `/app/storefront/media`, each with its name and the number of pages that use it, in a draft or live. The last uploaded comes first.

- **Find images** by searching their names, by filtering on use, type and the date of the upload, and by sorting. All of it is in the address.
- **Upload** opens a drawer. Drop images there, or click to choose them, several at once. JPG, PNG, WebP, GIF and SVG are accepted, up to 20 MB each. While the library is empty, you can also drop them on the page itself.
- **Each file has its own progress,** and one that is refused does not keep the others out. Three are sent at a time. Cancel one with its cross. An image that was stored already is deleted again. When that fails, or nobody can say whether it was stored, the file stays in the drawer, which tells you to look in the library. If you cancel in the very last moment, an image can show up in the library without a message.
- **You can go on working:** uploads continue when you close the drawer or open another screen of the admin, and Media says how many are left. When you close the browser tab, the browser asks first.
- **When you sign out,** files that still wait are not sent. You find them in the drawer after you sign in again in the same tab. When someone else signs in there, your uploads end, and that person sees nothing of them.
- **When one failed,** the drawer says why, and has **Send again** where that can help. When the server's answer was lost, or was an error of the server, the image may be in the library already, so look for it before you send it again.

Click an image to open it. It has an address of its own, such as `/app/storefront/media/sfimage_01…`.

- **The file name** is what the library calls the image. Visitors do not see it.
- **The alt text** is read out to people who cannot see the image. It is the same everywhere the image is used. There is no draft: visitors get it as soon as you click **Save**.
- **In a store with several languages,** choose one above the image to translate the alt text. The original is above the field. An empty translation shows the original. The rest of the drawer is only in the original.
- **Used in** lists the pages, product descriptions and [site settings](#site-settings) that use the image, in a draft or live, in any language. Settings of one sales channel name it. Click one to open it.
- **What you did not save** is lost when you close the drawer, choose another language or go to another page, so you are asked first.
- **When the answer to a save is lost,** the drawer looks whether it was made. When it cannot find out, it says that your changes may be saved already. Click **Save** again: it looks first, and sends only what is missing.
- **Delete** removes the image and its file for good. It cannot be used while a page uses the image. When only earlier versions of pages do, you are told which ones, because the image would be missing if you restored one.
- **When someone was faster:** if a page has started to use the image, it is not deleted, and the drawer shows the page. If someone has deleted the image while it was open, the drawer says so, and you can still copy your texts. When two people change the same text, the last one wins.

### Messages from visitors

**Form messages**, at `/app/storefront/messages`, has what visitors sent through the [Contact form](#post-storecontentformsentry_idblock_id) of a page or a product's description, the last one first. Each has the title that the page had then, and in a store with several sales channels the one it was sent from, or "Unknown" when that was not clear.

- **Find messages** by searching names, email addresses and texts, by filtering on sales channel and date, and by sorting. All of it is in the address.
- **Click a name** to read the message. It has an address of its own, such as `/app/storefront/messages/sfmessage_01…`.
- **Reply by email** opens your own mail program with the visitor's address. The plugin does not send or keep your answer.
- **Delete** removes a message for good, also from the database. A message stays when its page is changed or deleted. It is personal data, so delete it when you no longer need it, or have the old ones [deleted by themselves](#how-long-messages-are-kept).
- **In a store with Medusa's roles,** a user needs the permission to read customers to see the messages, and the one to delete customers to delete them.

You can also get [an email about each message](#emails-about-form-messages).

## Read content in a storefront

These routes need the publishable API key, in the header `x-publishable-api-key`, as Medusa's other store routes do. They return published content only. A change to a draft is not visible until it is published. The one exception is [the preview](#preview-a-draft), which needs a token as well.

Every answer depends on the publishable key, on `sales_channel_id` and on the language. The key, and a language that comes from a header, are not in the address, so a shared cache, such as a CDN, has to tell answers apart by the headers `x-publishable-api-key` and `x-medusa-locale` too, or one storefront could get the content of another.

### Sales channels

A page is in all sales channels or in chosen ones, and a storefront gets only the pages of its publishable key's channels. Two pages can have the same address when they share no channel, so each storefront can have its own `/about-us`.

A key with one channel needs nothing more. With several, add `?sales_channel_id=sc_01…` to a request to get the answer for one of them. Without it:

- the list has the pages of all the key's channels, each once;
- an address that leads to more than one page gets a `400` with `code: "sales_channel_required"`;
- the homepage is the default one, and so are the site settings.

A key without a sales channel gets a `400`, and so does a channel that is not one of the key's. No answer has a channel's id.

### The language of an answer

Name the language as for Medusa's products: with `?locale=de-DE`, or with the header `x-medusa-locale`. The parameter comes first. Without either, the answer is in the original language. Use the parameter when anything between the storefront and Medusa caches answers by their address, such as a CDN: with the header alone, the address is the same in every language, and visitors could get the wrong one.

- **What is not translated is in the original,** text by text. So a page is there in every language of your store, also in one that you add later, unless an editor switched the language off for it.
- **A page has one address in each language:** its own there, or else the original's. Only that one works. When the German address is `ueber-uns`, then `about-us` gives a `404` with `?locale=de-DE`, and `ueber-uns` gives a `404` without it. Use `alternates` to link from one language to another.
- **A page that is off in the language** gives a `404`, and is neither in the list nor in its `count`. Only `GET /store/content/home`, `GET /store/content/settings` and `GET /store/content/menus/:role` never disappear for a language: they answer in the original then, with `locale: null`.
- **A language that the store does not have** gives the original, with `locale: null`, and so does the one in `defaultLocale`. The store's languages are read for each request, so a language that you remove in Medusa is gone at once. Its translations stay, and are back when you add it again.

Adding or removing a language of the store sends no event of this plugin, so refresh your storefront's pages yourself after it.

### `GET /store/content/entries/:type/:slug`

One entry with its blocks, in the order of the page. The types with addresses are `page`, [`post` and `post_category`](#the-fields-of-the-blog), and [your store's own](#your-own-content-types); [the description of a product](#get-storecontentproductsproduct_id), [the content of a collection or a category](#get-storecontentcollectionscollection_id-and-categoriescategory_id) and [the site settings](#get-storecontentsettings) have routes of their own. With `/page/ueber-uns?locale=de-DE`:

```json
{
  "entry": {
    "id": "sfentry_01…",
    "type": "page",
    "product_id": null,
    "collection_id": null,
    "category_id": null,
    "locale": "de-DE",
    "title": "Über uns",
    "slug": "ueber-uns",
    "alternates": [
      { "locale": "en-US", "slug": "about-us" },
      { "locale": "de-DE", "slug": "ueber-uns" }
    ],
    "published_at": "2026-12-22T10:00:00.000Z",
    "is_homepage": false,
    "fields": {
      "seo_title": "",
      "seo_description": "",
      "seo_image": null,
      "hide_from_search": false
    },
    "blocks": [
      {
        "id": "sfhero_01…",
        "type": "hero",
        "fields": {
          "heading": "Hallo",
          "text": "",
          "image": {
            "url": "https://files.example.com/….jpg",
            "alt": "Leinen",
            "width": 1600,
            "height": 900
          },
          "button_label": "Kontakt",
          "button_link": { "url": "/kontakt" }
        }
      },
      {
        "id": "sfrich_01…",
        "type": "rich_text",
        "fields": {
          "content": {
            "type": "doc",
            "content": [
              {
                "type": "paragraph",
                "content": [{ "type": "text", "text": "Seit 1990." }]
              }
            ]
          }
        }
      }
    ]
  }
}
```

- **`product_id`, `collection_id` and `category_id`** name the product, the collection or the category of Medusa that an entry is for. All three are `null` for a page.
- **`locale`** is the language of the answer, or `null` for the original. It is the language that you asked for also when some texts, or all of them, are not translated.
- **`alternates`** has the page's address in every language that it is live in, for a language switcher and `hreflang` tags. The original comes first. Its `locale` is your `defaultLocale`, or `null` when you did not set that option.
- **`slug` is the page's whole address** in the language of the answer, without the leading slash. It can have several parts, such as `about/team`, which says nothing about a page at `about`. So do not build a storefront route that takes only one part: in Next.js, use `[...slug]` and join the parts with `/`. Pass the slug through `encodeURIComponent` when you put it in the request's address, which makes `about%2Fteam` of it.
- **`published_at`** is when the version that is live was published, so it changes with every publish.
- **`is_homepage`** is `true` for the page that `GET /store/content/home` returns to the same key and `sales_channel_id`. A homepage keeps an address of its own, so use this to send visitors from there to `/`.
- **A link** is `{ "url": "…" }`, or `null` when there is none. The address starts with `https://`, `http://`, a single `/`, `mailto:` or `tel:`. A link to a page or another entry, a product, a collection or a category gives its address of now, in the language that you asked for and by [the option `paths`](#paths) or the `path` of the type, such as `/products/shirt`. It is `null` while your visitors cannot see what it leads to: a page, another entry or a product that is not published, is off in the language or is in none of the request's channels, or a category that is not active or is internal, or is below one like that. A link of a language's own is then the original's instead. Put what your storefront has in front of every address, such as a language, before each `url` that starts with `/`.
- **Rich text** is a [Tiptap](https://tiptap.dev) JSON document, or `null` when it is empty. It has only paragraphs, headings of level 2 and 3, bulleted and numbered lists, line breaks, bold, italic and links.
- **An empty text** is `""`.
- **An image** is `{ "url": "…", "alt": "…", "width": 1600, "height": 900 }`, or `null` when there is none, also when it was deleted. A language can have another image than the original. `alt` is in the language of the answer, or else in the original, and can be `""`. `width` and `height` are in pixels, and both `null` for an SVG that does not state them. A page's `seo_image` is for a link to the page that someone shares.
- **A date** is a day without a time and a time zone, such as `"2027-01-31"`, or `null`. Read and show it in one time zone, such as UTC, or some visitors see the day before.
- **A choice** is one of its options, such as `"left"`, and never empty. It is the same in every language.
- **A number** is a whole one, and never empty.
- **Products** are `[{ "id": "prod_…" }]` in the order to show them, or `[]`, and a collection is `{ "id": "pcol_…" }` or `null`. The plugin gives only the ids. Load the rest from Medusa's own routes, such as `GET /store/products?id[]=…&limit=100`, which know your prices and your stock. Send the `limit`: without it, Medusa returns only 50, and the others would look as if they were deleted. Medusa leaves out a product that was deleted, that is a draft or that is not in the key's sales channels, so there can be fewer than there are ids.
- **A list** has its items in order, as `[{ "id": "…", "fields": { … } }]`, and is `[]` when it is empty. An item has its `id` in every language, and keeps it when it is moved. Its fields have the forms above.
- **A block that is limited to other languages** is left out, with the items of its list.
- **New keys can appear** in an entry, a block, an item, a link, an image or a product. Ignore those you do not know, and skip a block whose `type` you have no component for.

#### The fields of the blog

A `post` has these `fields` beside its `blocks`:

```json
{
  "excerpt": "What the harvest looked like this year.",
  "cover": {
    "url": "https://files.example.com/….jpg",
    "alt": "A field of flax",
    "width": 1600,
    "height": 900
  },
  "author": "Anna",
  "date": "2027-01-31",
  "categories": [
    {
      "id": "sfentry_01…",
      "title": "News",
      "slug": "news",
      "url": "/blog/categories/news"
    }
  ],
  "seo_title": "",
  "seo_description": "",
  "seo_image": null,
  "hide_from_search": false
}
```

A `post_category` has a `description` and the same four fields for search engines, and its `blocks` are always `[]`.

- **`date`** is the day of the post for its readers, which is not `published_at`. It is `null` only in [a preview](#preview-a-draft), while the draft has none.
- **`categories`** are in the order of the draft and in the language of the answer. One that your visitors cannot see is left out: a category that is deleted, not published, off in the language or in none of the request's channels. The `slug` is its whole address, and `url` follows [the option `paths`](#paths).

#### When there is nothing

A type that does not exist, an address that does not exist in the language, a page that is not published, one that is off in the language and one that is in none of the request's channels all give the same answer, `404`:

```json
{ "type": "not_found", "message": "There is no published content at this address." }
```

#### The fields of each block

Those in bold are required to publish. Be ready for an empty one all the same, such as an image that was deleted without the plugin:

| `type` | `fields` |
| --- | --- |
| `hero` | **`heading`**, `text`, `image`, `button_label` and `button_link` |
| `product_grid` | `heading`, **`source`** (`"products"` or `"collection"`), **`products`** or **`collection`**, and **`limit`** |
| `image_with_text` | **`image`**, **`heading`**, **`text`**, **`image_side`** (`"left"` or `"right"` of the text), `button_label` and `button_link` |
| `rich_text` | **`content`**, a rich text |
| `faq` | `heading` and **`questions`**, a list whose items have **`question`** and **`answer`** |
| `contact_form` | **`heading`**, `intro` and **`success_message`**, the text to show after a message was sent |
| `call_to_action` | **`heading`**, `text`, **`button_label`** and **`button_link`** |

`text` and `answer` are plain, and can have line breaks. In the original, a button has both its label and its link, or neither. Check both all the same: a translation can have one of them alone, and a link can lead to something that visitors cannot see now.

A Product grid shows either chosen products or one collection. `source` says which, and the other one is empty. `limit` is the most products to show, from 1 to 100. `products` has all that were chosen, up to 100, so leave out what Medusa does not return before you cut at `limit`. [`apps/storefront`](../../apps/storefront/lib/products.ts) has an example.

### `GET /store/content/redirects`

Where a visitor goes on who opened an address at which your storefront has nothing. Ask it before you show a `404` of any kind, also for a product, in the language of the visitor. `path` is the whole address, encoded as one parameter: `/store/content/redirects?path=%2Fshop%2Ftowel.html%3Fid%3D12`.

```json
{ "redirect": { "url": "/products/towel", "is_typed": false } }
```

It looks for these, in this order:

1. **An entry that is live at the address,** of the type that [the option `paths`](#paths) has there: a post, and not a page, at `/blog/care`. Then there is no redirect, and the answer is the `404`.
2. **[A redirect that was typed](#redirects).** One whose target visitors cannot reach now does not count.
3. **An entry that had the address before,** as the next route has it, of any type.

- **`url`** is made as that of [a link](#get-storecontententriestypeslug), or is the address that was typed for the redirect, which can also lead to another website.
- **`is_typed`** is `true` for a typed `url`, which is meant as it is. When your addresses have a language, put it before the others only, and before a typed one when you asked without the language.
- **An old address can have a language too,** such as `/de/alt.html`. When yours begin with one, ask first with the whole address and then without the language, as [`apps/storefront`](../../apps/storefront/lib/moved.ts) does. Follow the way before you send a visitor on, as it does too: the plugin refuses circles, but does not know your languages, so one from `/kontakt` to `/de/kontakt` could come back to itself.
- **The answer is the same `404`** as above when there is nothing, and a `400` without a `path`.

Use a permanent redirect, such as `308`, but do not let browsers keep it: a page can be at the address one day.

### `GET /store/content/redirects/:type/:slug`

Where the page is now that had this address before. Ask it after a `404` for a page, in the same language, and send the visitor there. With `/page/about`, for a page that is at `/about-us` now:

```json
{ "redirect": { "url": "/about-us" } }
```

- **`url`** is made as that of [a link](#get-storecontententriestypeslug): by [the option `paths`](#paths), `/` for the homepage, and without what your storefront has in front of every address, such as a language.
- **Every address counts that the page had while it was published,** and leads straight to the current one. An old address of the original counts in every language, and one of a language only there.
- **The answer is the same `404`** as above when no page had the address, when the page that had it is offline, off in the language or in none of the request's channels, and when another page is at the address now. Of two pages that both had it, the one that left it last counts.

Use a permanent redirect, such as `308`, but do not let browsers keep it: a page can go back to an old address. In Next.js, `permanentRedirect` in a page that is made for each request does so, as [`apps/storefront`](../../apps/storefront/components/live-page.tsx) has it.

### `GET /store/content/home`

The homepage, as `{ "entry": … }` in the form above. It is the sales channel's own homepage, or the default one when the channel has none. When there is neither, the answer is the same `404`. A homepage that is off in the language is returned in the original, with `locale: null`.

It is also `404` while the homepage is offline, even when that is the channel's own and there is a default. This is rare, because a homepage cannot be unpublished. It can happen when a publish of the page fails in a later step, such as one of your own workflow's, and another page has taken its old address in the meantime: the page cannot go back there and ends up offline. Publish it again, with a free address, or choose another homepage.

### `GET /store/content/products/:product_id`

The rich description of a product, with its blocks, as `{ "entry": … }` in the form above. Ask with the id that Medusa's own Store API has for the product:

```json
{
  "entry": {
    "id": "sfentry_01…",
    "type": "product",
    "product_id": "prod_01…",
    "collection_id": null,
    "category_id": null,
    "locale": null,
    "title": "",
    "slug": "",
    "alternates": [
      { "locale": "en-US", "slug": "" },
      { "locale": "de-DE", "slug": "" }
    ],
    "published_at": "2026-12-28T10:00:00.000Z",
    "is_homepage": false,
    "fields": {
      "description": {
        "type": "doc",
        "content": [
          {
            "type": "paragraph",
            "content": [{ "type": "text", "text": "Soft linen." }]
          }
        ]
      }
    },
    "blocks": []
  }
}
```

- **`fields.description`** is a rich text. `blocks` can be empty.
- **`title` and `slug`** are always `""`, also in `alternates`, which only says in which languages the description is live. The product's name and address are Medusa's.
- **Visitors see it when they can see the product.** The product has to be published, and in one of the request's sales channels. Medusa is asked on each request, so a change of either shows or hides the description at once.
- **A `404` means: show Medusa's own `description`.** It is the same answer whether there is no description, it is not published or it is off in the language, or the product cannot be seen.

When you cache the answer, refresh it after Medusa's own product events too. A product that is unpublished or leaves a sales channel sends no event of this plugin.

### `GET /store/content/collections/:collection_id` and `/categories/:category_id`

The content of a collection or a product category, for the page that lists its products, as `{ "entry": … }` in the form of [a product's](#get-storecontentproductsproduct_id). Its `type` is `collection` or `category`, and `collection_id` or `category_id` names it. What is different:

- **`fields.description` can be `null`,** because blocks alone are enough, such as a banner. Show Medusa's own `description` of a category then. A collection has none.
- **Everybody can see a collection,** with every publishable key, because Medusa gives it no status and no sales channels.
- **Visitors see the content of a category** while the category and all above it are active and not internal. Medusa's own route returns a category below a hidden one, but this one gives a `404` for it. Medusa is asked on each request.
- **A `404` means: show the page without it,** as you would without this plugin.

Load the products yourself, with `GET /store/products?collection_id[]=…` or `?category_id[]=…`. When you cache the answer, refresh it after Medusa's own events of categories too.

### `GET /store/content/settings`

What every page of the storefront shares, as `{ "entry": … }` in the form above:

```json
{
  "entry": {
    "id": "sfentry_01…",
    "type": "settings",
    "product_id": null,
    "locale": null,
    "title": "",
    "slug": "",
    "alternates": [
      { "locale": "en-US", "slug": "" },
      { "locale": "de-DE", "slug": "" }
    ],
    "published_at": "2026-12-29T10:00:00.000Z",
    "is_homepage": false,
    "fields": {
      "site_name": "Linen & Co",
      "logo": {
        "url": "https://files.example.com/….svg",
        "alt": "Linen & Co",
        "width": 160,
        "height": 40
      },
      "footer_text": "Linen since 1990.",
      "email": "hello@example.com",
      "phone": "",
      "announcement": "Free shipping this week",
      "social_links": [
        {
          "id": "sfsocial_01…",
          "fields": {
            "network": "instagram",
            "link": { "url": "https://instagram.com/example" }
          }
        }
      ],
      "seo_title": "",
      "seo_description": "",
      "seo_image": null
    },
    "blocks": []
  }
}
```

- **Which settings:** those of the sales channel, once they are published, or else the default ones. The two are never mixed: a field that is empty in the channel's own is empty in the answer. A key with several channels gets the default ones, unless it names a channel in `sales_channel_id`. When none are published, the answer is the usual `404`, so have a name to show without them.
- **`title`, `slug` and `blocks`** are always empty, also `slug` in `alternates`, which only says in which languages the settings are live.
- **Languages** work as on a page, field by field, but settings that are off in a language are still returned, in the original with `locale: null`.
- **`site_name`** is required to publish, and so is the `link` of each social link. Every other field can be empty. `footer_text` is plain, and can have line breaks.
- **`social_links`** are in the order to show them. `network` is `instagram`, `facebook`, `tiktok`, `youtube`, `x`, `linkedin`, `pinterest` or `other`. Later versions can add more, so show one that you do not know as `other`. `link` can be another one in a language, and is `null` when it was broken without the plugin: leave such an item out.
- **`seo_title`, `seo_description` and `seo_image`** are for pages that have none of their own. The answer for a page never has them: put them in yourself. A page without `seo_title` shows its own title before this one.

When you cache the answer, refresh everything that shows settings after each [event of an entry](#react-to-changes) with the `type` `settings`, and after one [of an image](#when-an-image-changes) that has such an entry in `entries`. Neither says for which channel they are.

### `GET /store/content/menus/:role`

The menu of one [place](#menus), such as `/store/content/menus/header`, ready to show:

```json
{
  "menu": {
    "id": "sfentry_01…",
    "role": "header",
    "locale": null,
    "published_at": "2026-12-29T10:00:00.000Z",
    "items": [
      {
        "id": "sfmenuitem_01…",
        "label": "Shop",
        "link": null,
        "children": [
          {
            "id": "sfmenuitem_01…",
            "label": "Shirts",
            "link": { "url": "/collections/shirts" },
            "children": []
          }
        ]
      }
    ]
  }
}
```

- **Items** have up to three levels, and are in the order to show them. `label` is never empty: an item without one of its own has the name of what it leads to, in the language of the menu. A language that has a typed address for such an item keeps the name of what the original leads to, and does not have the item while nobody can see that: give the item a label there.
- **`link`** is [a link as everywhere](#get-storecontententriestypeslug), or `null` for a heading, which can have an empty `children`. An item that leads to something that your visitors cannot see now is left out, with everything below it.
- **Which menu:** the one of the sales channel, once it is published, or else the default one, as for [settings](#get-storecontentsettings). When there is none, also for a place that you do not have, the answer is the usual `404`.
- **Languages** work as for settings: a menu that is off in a language is returned in the original, with `locale: null`. Its links lead to the language that you asked for all the same.

When you cache the answer, refresh it after every [event of an entry](#react-to-changes), because a page in it can have moved or be gone, and after Medusa's own events of products, collections and categories.

### `GET /store/content/entries/:type`

The published entries of a type, for sitemaps and static builds. They have the form above, without `blocks`, but with the lists in their fields. The last published comes first, and posts are [in the order of their date](#a-list-of-posts).

```json
{ "entries": [], "count": 0, "offset": 0, "limit": 20 }
```

`limit` is 20 unless you give another, and at most 100. Use `offset` to get the next page. `count` is the number of entries on all pages. A publish, an unpublish or a delete between two requests moves the entries, so one can appear twice or be missed. An unknown type gives the same `404`, and so do `product`, `collection`, `category`, `settings` and `menu`, which have [routes](#get-storecontentproductsproduct_id) [of their](#get-storecontentsettings) [own](#get-storecontentmenusrole).

The list includes pages that are hidden from search engines. Leave those with `fields.hide_from_search` out of a sitemap. Without a `locale`, it has every page, with its address in each language in `alternates`, so a sitemap needs no requests for the other languages. With a `locale`, it has the pages that are on in that language.

#### A list of posts

`GET /store/content/entries/post` has the newest `date` first, and posts of the same day by when they were created, the last one first. A date in the future does not hide a post.

`category` finds the posts of one category, by its address in the language that you ask for: `/store/content/entries/post?category=neuigkeiten&locale=de-DE`. When there is no such category for your visitors, the answer is the `404` of an address, and a category without posts has an empty list. With another type than `post`, `category` gets a `400`.

### Preview a draft

`GET /store/content/preview/:id` returns a draft, or an earlier version, as `{ "entry": … }` in the form of a published entry with its blocks, so that your storefront can render it with the same code. `:id` is the entry's id. It takes a token in the header `x-storefront-studio-preview-token`, beside the publishable key, and `locale` and `sales_channel_id` like the other routes.

The token comes from `POST /admin/content/entries/:id/preview-token`, for a signed-in admin user:

```json
{ "token": "…", "expires_at": "2026-12-25T10:15:00.000Z" }
```

It opens the draft of this one entry, as it was last saved, for 15 minutes. With `{ "version": 3 }` in the request's body, it opens that published version instead. Do not read anything from the token itself: its form can change. It is no login, and cannot be taken back before it expires, except by changing Medusa's `jwtSecret`, which also ends every admin's login. Fetch the preview on your server, and keep the token out of your logs.

What differs from a published entry:

- **What a publish would refuse is there,** or is empty: `title`, `slug` and any required field can be `""`, and a link, rich text or an image `null`. A value that is broken is in its empty form.
- **`published_at`** is when the page that is live was published, or `null` when none is. For an earlier version, it is when that one was published.
- **Texts** are those of the draft, and what is not translated is in the original, and so is a field that is switched off in Medusa's translation settings. A language that is switched off for the page is shown, so that its editor can see it. As on the live page, it is not in `alternates`. The alt text of an image is the one that is live, because an image has no draft.
- **The sales channels** are those of the draft too: a page that is in none of the request's channels gives the usual `404`, and so does one that was deleted.
- **The description of a product** is shown before the product is published, because it is written first. The key needs one of the sales channels that the product has now. Medusa's own Store API does not return such a product, so show the description and the blocks alone.
- **The content of a category** is shown before the category is active too, without its name and its products, which Medusa does not return either.
- **A token that is missing, changed, expired or for another entry** gives a `401` with `code: "invalid_preview_token"`. Get a new one and try again.
- **Nothing may be kept:** every answer of this route has `Cache-Control: no-store`, also an error. An error that Medusa gives before the route, such as the `400` for a missing publishable key, does not.

### `POST /store/content/forms/:entry_id/:block_id`

Sends what a visitor wrote in a Contact form. `:entry_id` is the `id` of the page, or of what describes a product, a collection or a category, and `:block_id` that of the block:

```json
{
  "name": "Ilze Kalniņa",
  "email": "ilze@example.com",
  "message": "Do you still make the striped cushion?",
  "website": ""
}
```

All three texts are required. A `name` can have 200 characters, an `email` 254 and a `message` 5000. The answer is `{ "success": true }`: show the block's `success_message` then.

- **`website` is a trap for bots.** Add a field with this name that people do not see and cannot reach with the keyboard, and send what is in it. When it is filled in, the answer is the same, but the message is dropped, and the server's log says so without its texts. It stops simple bots only.
- **A form that is at [its limit](#the-limit-of-a-form)** answers with a `429` with `code: "too_many_messages"`, and the message is not stored. Ask the visitor to try again later, and keep what they wrote.
- **When a field is wrong,** the answer is a `400` with `code: "invalid_form"` and all that is wrong as `errors`, each with the field as its `path`, a `code` and a `message` in English. The codes are `required`, `too_long`, `invalid_email`, `invalid_type`, `invalid_text` for characters that cannot be saved, and `unknown_field`. Translate them by their code.
- **`additional_data`** is optional, and goes to [a check of your own](#check-a-form-message-before-it-is-stored), such as the token of a captcha. It is not stored. When your check refuses the message, the answer has the `type` and the `message` of its error, and by default the status `400`.
- **The form has to be one that the visitor can see:** the page is published and in one of the request's channels, and the block is shown in the language. Anything else gives the usual `404`, so a form in [a preview](#preview-a-draft) cannot be sent.
- **Send `locale` in the same way** as for the page, so that the message says in which language it was written, and `sales_channel_id` if you use it there. A key with several channels and no `sales_channel_id` leaves the channel of the message unknown, unless the page is in only one of them.

A message is personal data. It is stored with the page's title of that moment, and stays when the page is changed, taken offline or deleted.

[`apps/storefront`](../../apps/storefront/components/contact-form.tsx) has a form as an example. It sends the message by way of its server, says at each field what is wrong and when the form is at its limit, and cannot be sent in a preview.

## Manage content

These routes are for a signed-in admin user, and are the same for every content type.

**In a store with Medusa's roles,** these routes ask for the permission [`storefront_content`](#roles-and-permissions): a `GET` and a token for the preview for `read`, a create, a duplicate and a new redirect for `create`, a delete, of one or several, for `delete`, and everything else for `update`. The answer to a create or a change has the content, also for a role without `read`. An import of redirects asks for `create` and `update`. A role without it gets a `403`. A secret API key has the roles of the user who made it, so give that user's role what your script needs.

| Route | Does |
| --- | --- |
| `GET /admin/content/entries` | [Lists entries](#list-entries), with filters, sorting, `offset` and `limit` |
| `POST /admin/content/entries` | Creates one, from its `type` and any of the draft's content. One for [a record of Medusa](#describe-a-product-a-collection-or-a-category) also takes its id. [Site settings](#site-settings-through-the-api) are created without content |
| `GET /admin/content/entries/:id` | Returns the entry with its draft |
| `POST /admin/content/entries/:id` | Saves the whole draft |
| `DELETE /admin/content/entries/:id` | Deletes the entry and its history for good |
| `POST /admin/content/entries/:id/publish` | Makes the draft live. `today`, such as `2027-01-31`, is the date for [a post](#the-blog) without one, and the day in UTC when you leave it out. A post that was published before gets the date of its last published version instead. `ends_at` is when the entry goes offline again, `null` for never; without it, [an end](#publish-at-a-time) that is still to come stays |
| `POST /admin/content/entries/:id/unpublish` | Takes the entry offline; the draft, the history and what is scheduled stay |
| `POST /admin/content/entries/:id/schedule` | Keeps the draft as it is now, [to go live at a time](#publish-at-a-time), or changes that time |
| `DELETE /admin/content/entries/:id/schedule` | Cancels that; `404` when nothing is scheduled |
| `POST /admin/content/entries/:id/end` | Changes when a live entry goes offline, as `{ "ends_at": "…" }`, or `null` for never |
| `POST /admin/content/entries/:id/duplicate` | Creates a new draft from this one |
| `GET /admin/content/entries/:id/versions` | Lists the published versions, with `offset` and `limit`. `starts_at` is the time for which one was scheduled, `null` for one that was published by hand |
| `GET /admin/content/entries/:id/versions/:number` | Returns one version with its content |
| `POST /admin/content/entries/:id/versions/:number/restore` | Copies a version into the draft |
| `POST /admin/content/entries/:id/preview-token` | Returns a token [to preview the draft](#preview-a-draft) or one version |
| `GET /admin/content/products` | [Lists the products](#list-products-with-their-descriptions) of your Medusa store with their descriptions, with filters, sorting, `offset` and `limit` |
| `GET /admin/content/collections/:id`, `GET /admin/content/categories/:id` | Returns [one of them with its content](#describe-a-product-a-collection-or-a-category) |
| `GET /admin/content/links` | [Describes the targets](#write-a-link) of links: their names, addresses and languages, and whether visitors can reach them |
| `GET /admin/content/storefronts` | Returns `{ storefronts }`, [the option](#storefronts) with all its keys, `page_path`, which is [`paths.page`](#paths), and `paths` with the path of each type that has addresses, and with that of a `collection` and of a `category`, by its name: `sales_channel_ids` is `null` for all channels |
| `GET /admin/content/languages` | Returns `{ languages, original }`: the store's languages that pages can be translated to, each as `{ code, name }`, and in the same form your `defaultLocale`, or `null` without it |
| `GET /admin/content/version` | Returns `{ version, newer_version, checked_at }`: the installed version of the plugin, a newer one or `null`, and when [npm](#newer-versions) last answered. `checked_at` is `null` when it has not, or with `updateCheck: false`. Asking this route can ask npm |
| `GET /admin/content/placements` | Lists the homepages and whose site settings there are, as `{ id, role, sales_channel_id, entry_id }` with the `role` `homepage` or `settings`, with `offset` and `limit` |
| `POST /admin/content/placements` | Sets or replaces a homepage, at once |
| `DELETE /admin/content/placements/:id` | Removes a channel's own homepage, so that the default takes over |
| `GET /admin/content/redirects` | [Lists the redirects](#redirects) that were typed, with filters, sorting, `offset` and `limit` |
| `POST /admin/content/redirects` | Adds one, at once |
| `GET /admin/content/redirects/address?path=…` | Tells [what visitors see](#redirects) at an address |
| `POST /admin/content/redirects/imports` | Reads [a CSV file](#import-redirects-from-a-file), and says what it would do |
| `POST /admin/content/redirects/imports/:transaction_id/confirm` | Imports that file |
| `GET /admin/content/redirects/:id` | Returns one as `{ redirect }` |
| `POST /admin/content/redirects/:id` | Changes what you send of it, at once |
| `DELETE /admin/content/redirects/:id` | Deletes one for good |
| `POST /admin/content/redirects/batch` | Deletes [several](#delete-several), for good |
| `GET /admin/content/definitions` | [Describes the content types and blocks](#content-types-and-blocks), with their fields |
| `GET /admin/content/images` | [Lists the images](#images) of the media library, with filters, sorting, `offset` and `limit` |
| `POST /admin/content/images` | Uploads one image |
| `GET /admin/content/images/:id` | Returns an image with its translations and where it is used |
| `POST /admin/content/images/:id` | Changes its name, its alt text or its translations, at once |
| `DELETE /admin/content/images/:id` | Deletes an image and its file for good, unless it is in use |

A save sends everything, and what is left out becomes empty. Send a block's `id` back to keep the block, and leave the `id` out to add one. Rich text is sent as a JSON text:

```json
{
  "revision": 1,
  "title": "About us",
  "slug": "about-us",
  "sales_channel_ids": ["sc_01…"],
  "fields": { "seo_title": "About" },
  "blocks": [
    { "type": "hero", "fields": { "heading": "Hello" } },
    {
      "type": "rich_text",
      "fields": {
        "content": "{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Since 1990.\"}]}]}"
      }
    }
  ]
}
```

The items of a list, such as the questions of an FAQ, are small blocks in the field of the list, each with an `id`, `fields` and [`translations`](#translations) of its own:

```json
{
  "type": "faq",
  "fields": {
    "heading": "Questions",
    "questions": [
      {
        "id": "sffaqitem_01…",
        "fields": { "question": "Do you ship abroad?", "answer": "Yes." },
        "translations": {
          "de-DE": { "answer": { "value": "Ja.", "original": "Yes." } }
        }
      },
      { "fields": { "question": "Is it linen?", "answer": "Always." } }
    ]
  }
}
```

Their ids work as those of blocks do. Send an item back with its `id`, also in another place or in another block of the same type, and it stays the same item with its translations. A list has at most 100 items, and its items cannot have a list.

A Product grid has the ids of products, in order, and of a collection of your Medusa store:

```json
{
  "type": "product_grid",
  "fields": {
    "heading": "New this week",
    "source": "products",
    "products": ["prod_01…", "prod_02…"],
    "collection": "",
    "limit": 8
  }
}
```

`source` says which of the two is shown. The draft keeps the other one, which is not needed to publish, not looked up and not given to a storefront. A product or a collection that does not exist is a warning on a save and an error on a publish. One that is a draft or in another sales channel is allowed. When one is deleted from Medusa after the publish, the page stays as it is, and the next publish is refused until you take it out.

`sales_channel_ids` is the list of the page's sales channels, or `null` for all of them, which is also what leaving it out means. Like the rest of the draft, it changes for visitors on the next publish. An empty list, or a channel that does not exist, is a warning on a save and an error on a publish.

Saving, publishing and restoring need the draft's current `revision`, which is in `entry.draft` of every answer with an entry. Some answers have details of their own:

- **`409`, `code: "revision_conflict"`:** someone saved the draft in the meantime. `revision`, `saved_at` and `saved_by` say which revision is current, and who saved it and when. Nothing was changed.
- **`400`, `code: "invalid_content"`:** `errors` lists every problem with its `path`, such as `blocks.<block id>.fields.heading`, a `code` and a `message`. A path into a list goes on with the item, as in `blocks.<block id>.fields.questions.<question id>.fields.answer`. A block or an item without an `id` has its position there, from 0. `duplicate_id` is at an `id` that is there twice or that another page has, `invalid_id` at one that the server cannot have given, and `too_many_items` at a list with more than 100 items. `slug_in_use` also has `used_by`, with the `id` and the `title` of the page that has the address. The path `sales_channel_ids` has the codes `required` for an empty list, `unknown_channel` for a channel that does not exist, and `entry_in_use` for channels that leave out one where the page is the homepage. `unknown_image` is at a field with [an image that does not exist](#images), and `invalid_option` at a choice whose value is not one of [its options](#content-types-and-blocks). `invalid_number` is at a number that is not a whole one in its range. A field with products has `too_many_items` for more than 100, `duplicate_id` for a product that is there twice, and one `unknown_product` for each that does not exist, with its id in the message. A collection that does not exist gives `unknown_collection`. A link to something that does not exist has `unknown_page`, `unknown_entry`, `unknown_product`, `unknown_collection` or `unknown_category`. A category of a post that does not exist is no error: a publish leaves it out. One answer lists at most 1000 products and collections that do not exist, and a publish is refused until there are none. `invalid_id` is at such a field too, for an id with more than 100 characters. `unknown_block` is at the `type` of a block that has no definition, `unknown_field` at a field that its definition does not have, and `disabled_block` at the `type` of a new block that is [switched off](#switch-off-change-or-remove-a-block). What the stored draft has already, unchanged and in the same block, is not refused for its definition: a save keeps it, and `warnings` has the same path and code. Only a warning, never an error, is `hidden_address`, for an address like `products/towel`: by [the option `paths`](#paths), the `path` of a store's own type or a storefront's `product_path`, something else is at addresses like it, and your storefront's code decides which one visitors see.
- **`400`, `code: "entry_in_use"`:** the page is a homepage, so it cannot be unpublished or deleted. `placements` says where.

### Publish at a time

```json
{ "revision": 3, "starts_at": "2027-01-31T09:00:00+02:00", "ends_at": "2027-02-07T00:00:00+02:00" }
```

Send this to `POST /admin/content/entries/:id/schedule`. What goes live is the draft as it is now: later edits stay in the draft. It is checked as a publish is, and again when it goes live. What was scheduled before is replaced, and a publish by hand takes it away.

- **`starts_at`** is when it goes live, up to a minute later. **`ends_at`** is when it goes offline again. Without it, the end that there is stays; `null` is for never. Both have to be in the future, or the answer is `invalid_content` with the code `not_in_future` or `ends_before_start` at the time.
- **Without `revision`,** only the times of what is scheduled change, and not its content.
- **`day`,** such as `2027-01-31`, is the date for [a post](#the-blog) without one. Without it, that is the day of `starts_at` in UTC.
- **A homepage, site settings and menus** cannot have an end, because they cannot go offline. An entry with an end cannot become a homepage.

Every entry has what is scheduled, and when what is live goes offline:

```json
{
  "ends_at": null,
  "end_refusal": null,
  "scheduled": {
    "id": "sfver_01…",
    "revision": 3,
    "starts_at": "2027-01-31T07:00:00.000Z",
    "ends_at": "2027-02-06T22:00:00.000Z",
    "scheduled_at": "2027-01-28T12:30:00.000Z",
    "scheduled_by": { "id": "user_01…", "name": "Anna" },
    "refusal": null
  }
}
```

**When it is refused at its time,** because another page took the address for example, everything stays as it was, and the admin gets a notification. `refusal`, or `end_refusal` for an end, has the reason as `{ refused_at, code, message, errors }`, with the `errors` of `invalid_content`. It is not tried again until you set a new time.

A scheduled job of Medusa does this every minute, so it needs a server in [the worker mode](https://docs.medusajs.com/learn/production/worker-mode) `shared`, which is the default, or `worker`. What was due while none ran is done when one is back. The workflows are `storefrontStudioScheduleEntryWorkflow`, which has a hook `validate` as the publish has, `storefrontStudioCancelScheduleWorkflow` and `storefrontStudioChangeEndWorkflow`.

### Old addresses

An entry that is not in a list also has the addresses that it had while it was published, the last one first:

```json
{ "old_addresses": [{ "locale": null, "slug": "about", "stopped_at": "2027-01-01T10:00:00.000Z" }] }
```

`locale` is `null` for an address of the original, which counts in every language. [A storefront sends visitors](#get-storecontentredirectstypeslug) from there to the page. An address that the page gets back is no longer in the list. `old_addresses` is `null` when it could not be read; the rest of the answer is right, and a change that you sent is saved. Nobody can add or remove one by hand. For any other address there are [redirects](#redirects).

### Redirects

From an old address that no page ever had, such as one of an earlier shop, to where visitors should go:

```json
{
  "path": "/shop/towel.html?id=12",
  "reference": "product",
  "reference_id": "prod_01…",
  "sales_channel_id": null
}
```

Post this to `/admin/content/redirects`. The answer is `{ redirect }`, with the same keys, `url`, an `id`, `created_at` and `updated_at`. It counts at once.

- **`path`** starts with one `/` and can have parameters. It is the same with and without a slash at the end, encoded or not, and with its parameters in any order, and comes back in one form, without that slash. Capitals count. A visitor can have more parameters than it names: of several redirects, the one that names the most counts.
- **It leads to a target or to a `url`.** `reference` is what is before the colon in [a link](#write-a-link), such as `page`, `product`, `collection`, `category`, `post` or a type of your store, and `reference_id` the id after it. The target has to exist, but not to be visible yet. `url` is a path, such as `/sale`, or starts with `https://` or `http://`. To change where a redirect leads, send the new target or the new `url` alone.
- **`sales_channel_id`** is one channel, or `null` for all, which is also what leaving it out means. An address can have one redirect for all channels and one for each. A channel's own counts for a request with that channel alone. It is deleted with the channel.
- **What is live at an address is not led away from.** The redirect counts when nothing is there any more. Each answer has `hidden_by`: `null`, or what is live at the address in one of the redirect's channels, as `{ type, id, title, sales_channel_ids }`. The last is `null` when that is so in all of the redirect's channels, and has the channels when it is so in some. `GET /admin/content/redirects/address?path=…`, with a `sales_channel_id` for one channel, tells the same of an address that has no redirect yet, and has it as a redirect would in `path`. What a role in Medusa may not see is not told.
- **The answer to a wrong one** is a `400` with `code: "invalid_redirects"`. `errors` has every problem with its `path`, which is the name of the key, a `code` and a `message`. The codes are `invalid_address`, `homepage_address` for the storefront's `/`, `address_too_long`, `address_in_use`, `invalid_link`, `required`, `circle` for a `url` that leads back in the end, `unknown_channel`, and for a target that does not exist those of [a link](#manage-content).

`GET /admin/content/redirects` returns `{ redirects, count, offset, limit }`. It takes `q`, which looks in the `path` and the `url`, `sales_channel_id` with one value or several, which finds only the channels' own, `reference` with one kind or several, where `address` finds those with a `url`, and `order` with `path` or `created_at`, with a leading `-` for descending. The last one that was added comes first when you leave `order` out. With `fields=id`, the redirects have only their `id`, and `limit` can be up to 10,000 in place of 100.

#### Delete several

`POST /admin/content/redirects/batch` takes the ids of up to 10,000 redirects, and deletes all or none of them:

```json
{ "delete": ["sfredirect_01…", "sfredirect_02…"] }
```

The answer is `{ deleted: { ids, object: "redirect", deleted: true } }`. When one of them is gone already, it is a `404`, and nothing is deleted. `POST /admin/content/form-messages/batch` does the same for [form messages](#form-messages), with the `object` `form_message`.

#### Import redirects from a file

Two requests, as for Medusa's import of products:

1. **Send the file** to `POST /admin/content/redirects/imports`, as `file` in a `multipart/form-data` body. Nothing changes yet. The answer is a `202` with a `transaction_id` and the `summary` of what it would do: how many redirects are `created`, `updated` and `unchanged`, and `left_out`.
2. **Confirm it** within an hour, with an empty `POST /admin/content/redirects/imports/:transaction_id/confirm`. The import is done when the answer, a `202`, is there. Its `summary` has what was done: the import looks again at what is stored by then. The user who sent the file gets a notification in the admin. A second confirmation gets a `404`.

- **The file** is a CSV file in UTF-8, up to 5 MB and 10,000 lines. Its columns are the old address, where it leads, and the name or the id of a sales channel, or nothing for all. Commas, semicolons and tabs work between them, and the first line can name the columns. Of an old address with a domain, the part after the domain is taken. Where it leads is always a typed address, such as `/products/towel`, which does not follow a product to a new one.
- **A redirect that is there already** for the address and the channel is changed, so the same file can be imported again.
- **`left_out`** has each line with a mistake, as `{ line, path, code, with_line }`. The codes are those above, and `repeated`, `leads_to_itself` and `ambiguous_channel` for a name that several channels have. `with_line` is the line that it does not go together with. The other lines are imported.
- **A file that cannot be read** is refused with a `400` and the code `redirect_file_too_large`, `redirect_file_not_utf8`, `redirect_file_empty`, `redirect_file_too_long` or `redirect_file_open_quote`.

### Describe a product, a collection or a category

An entry of the type `product`, `collection` or `category` is for one record of Medusa. Create it with the record's id, as `{ "type": "collection", "collection_id": "pcol_01…" }`, or with `product_id` or `category_id`. After that, it is saved, translated, published and restored as a page is.

- **The first draft** has Medusa's plain description and its translations, so send no content with the request. A collection has no description in Medusa, and its draft starts empty.
- **Each record has one entry at most.** When there is one already, it is returned as it is.
- **Its name and address are Medusa's,** and so are the sales channels of a product. A save with a `title`, a `slug` or `sales_channel_ids` is refused with the code `belongs_to_product`, `belongs_to_collection` or `belongs_to_category`. It cannot be duplicated either.
- **When the record is deleted** in Medusa, its entry is too, for good, also if Medusa restores the record later.
- **A role** needs Medusa's permission to read products, collections or categories, whichever it is, and `storefront_content:create` to create one.

`GET /admin/content/collections/:id` returns `{ collection: { id, title, handle, entry } }`, and `GET /admin/content/categories/:id` returns `{ category: { id, name, handle, description, status, entry } }`. `entry` is as in [the list of products](#list-products-with-their-descriptions), `null` when there is none. `status` says whether visitors see the category: `available`, `inactive` or `inactive_above`, as for [a link](#write-a-link). In a store with Medusa's roles and permissions, they need `product_collection:read` or `product_category:read`, and `storefront_content:read`.

### Site settings through the API

[Site settings](#site-settings) are entries of the type `settings`: one default set, and at most one for each sales channel. Create a set first, which takes nothing but these keys:

```json
{ "type": "settings", "sales_channel_id": "sc_01…", "copy_default": true }
```

- **`sales_channel_id`** says whose set it is. Leave it out, or send `null`, for the default set. A channel that does not exist gives a `400`.
- **`copy_default`** fills the first draft with a copy of the default set's draft and its translations. Without it, the draft is empty. It is refused with `code: "invalid_content"` and an error with the path `copy_default` and the code `nothing_to_copy` when there is no default set yet, and for the default set itself. The copy is made once: later changes to one set never reach the other.
- **The set that is there** is returned as it is when the channel, or the default, has one already. So it is safe to send the request again, and one that is not published yet counts too.
- **The answer** is `{ entry, warnings }`. `placements` of the entry has one item with the `role` `settings` and the `sales_channel_id`. That is also how you find whose a set is in `GET /admin/content/entries?type=settings`.

Then save, publish and restore it with the routes above, like a page. What differs:

- **There is no title, no address, no `sales_channel_ids` and no blocks.** Leave them out of a save, which refuses anything in them with the code `not_in_type`. Whose set it is cannot be changed.
- **To give a channel the default set again,** delete its own. The default takes over at once, and nothing brings the deleted set back.
- **The default set cannot be deleted,** because a channel without its own would lose what every page shares. No set can be unpublished, duplicated or previewed. The answer is a `400` with `type: "not_allowed"`. `/admin/content/placements` cannot set or remove them either.
- **When a sales channel is deleted in Medusa,** its set is deleted for good.

### Menus through the API

[Menus](#menus) are entries of the type `menu`: for each place at most one default, and at most one for each sales channel. Create one first, which takes nothing but these keys:

```json
{ "type": "menu", "title": "Main menu", "role": "header", "sales_channel_id": null, "copy_from": "sfentry_01…" }
```

- **`title`** is a name for editors, the same in every language. No storefront gets it. A publish needs it.
- **`role`** is one of the places in the option `menus`.
- **`sales_channel_id`** says whose menu it is. Leave it out, or send `null`, for the default one of the place.
- **`copy_from`** is the id of any other menu, whose draft is copied with its translations. Without it, the menu has no items. An id that is no menu's is refused with the code `nothing_to_copy`.
- **The menu that is there** is returned as it is, as for site settings. `placements` of the entry has one item with the `role` `menu:header`.

`fields.items` of its draft is a list in the order in which the menu is read. Each item has `label`, `link` and `depth`, which is 0, 1 or 2: it is below the nearest item before it with a smaller depth. The first item has the depth 0, and none is more than one deeper than the one before it; anything else is refused with `invalid_depth`. An item without a link is a heading. `link` is [any link](#write-a-link). When it leads to a page, a product, a collection or a category, `label` can be empty: the item then has the name of what it leads to.

A menu is saved, published, restored and translated as a page is. It cannot be unpublished, duplicated or previewed. Deleting it, also the default one of a place, is for good. The menus of a sales channel are deleted with the channel.

### List entries

`GET /admin/content/entries` returns `{ entries, count, offset, limit }`. Its parameters have the form that Medusa's own lists use, and an entry has to pass all of them:

| Parameter | Finds |
| --- | --- |
| `q` | Entries with this text in the draft's title or address |
| `type` | Entries of one content type, such as `page` |
| `id` | These entries |
| `role` | Entries that are used in this role, such as `homepage` or `menu:header`, in any sales channel |
| `status` | `draft` for not live, `published`, or `changed` for live with changes that are not published. Entries with [a schedule](#publish-at-a-time) have `scheduled` or, when something was refused at its time, `schedule_failed` instead. Only this filter has these two: the `status` of an entry stays one of the first three |
| `sales_channel_id` | Entries whose draft is in this channel, also those in all channels |
| `category_id` | Posts whose draft is in one of these categories, by the ids of their entries |
| `translations` | `ready` for entries with every text translated and up to date in every language, `not_started` for those without any translation, or `incomplete` for all between |
| `created_at`, `updated_at` | Entries created, or last saved, in a period: `updated_at[$gte]=2026-12-01&updated_at[$lt]=2027-01-01` |

- **Several values:** `id`, `role`, `status`, `sales_channel_id`, `category_id` and `translations` also take a list, as `status[]=draft&status[]=changed`, which finds the entries with any of them. More than 100 different values get a `400`.
- **Dates** take `$gte`, `$gt`, `$lte` and `$lt`, and are written as `2026-12-24`, which is its start in UTC, or with a time and a time zone, as `2026-12-24T10:00:00Z`. Encode the `+` of a time zone as `%2B`.
- **`order`** is `title`, `created_at` or `updated_at`, with a `-` before it for descending. The last saved comes first when you leave it out. For posts there is `date` too, which is that of the draft: with `-date`, those without one come first.
- **Pages:** `limit` is 20 unless you give another, and at most 100. `count` is the number of entries on all pages.
- **Anything unknown,** such as another status, column or operator, gets a `400`.

An entry in the list has the keys of an entry elsewhere but `medusa_edits` and `old_addresses`, and its `draft` has no `translations` and `blocks`. Its `fields` are only those that a list shows: the `cover`, `author`, `categories` and `date` of a post, the `description` of a category, and none of the other types. A category has `post_count`, the number of posts whose draft is in it, which is `null` for every other type. `image_url` is the address of the first image among the fields that a list shows, such as the cover of a post, or `null`. The `draft` has `item_count` too, the number of items in the lists that the entry itself has, such as those of a menu, or `null` for a type without a list. `live` is what visitors see, as `{ title, slug }` in the original, or `null` when the entry is not live. When a new address is not published yet, `live.slug` is the one that works and `draft.slug` the one to come.

Only an entry in the list, and one in [the list of products](#list-products-with-their-descriptions), has `translation_status`, which tells how far the draft's translations are in each language that the store has now:

```json
{
  "translation_status": [
    {
      "locale": "de-DE",
      "is_enabled": true,
      "total": 7,
      "missing": 2,
      "outdated": 1
    }
  ]
}
```

- **What counts:** the title and every other text and rich text that is filled in in the original, also for search engines and in the items of a list. Links, images and addresses do not count, and neither does a block that is not shown in the language.
- **`missing`** texts have no translation, and **`outdated`** ones were translated from a text that has changed since. With none of either, the language is ready.
- **`is_enabled`** is `false` where the page is off. The parameter `translations` ignores such a language, and finds a page that is off in every language as `ready`.
- **The language of the original** is not in the list, and a store without other languages has an empty one.

### List products with their descriptions

`GET /admin/content/products` returns `{ products, count, offset, limit }`, with every product of your Medusa store, also those without a description:

```json
{
  "id": "prod_01…",
  "title": "Linen shirt",
  "handle": "linen-shirt",
  "description": "A light summer shirt, woven in Riga.",
  "thumbnail": "https://…",
  "status": "published",
  "created_at": "2026-12-28T10:00:00.000Z",
  "sales_channel_ids": ["sc_01…"],
  "entry": {
    "id": "sfentry_01…",
    "type": "product",
    "product_id": "prod_01…",
    "collection_id": null,
    "category_id": null,
    "status": "changed",
    "draft": {
      "revision": 2,
      "fields": { "description": "{\"type\":\"doc\",\"content\":[…]}" },
      "block_types": ["image_with_text"]
    }
  }
}
```

- **The product's own keys** are what Medusa has now. `description` is its plain text or `null`, `status` says whether the product is published, and `sales_channel_ids` which channels it is in, `[]` for none. It is `null` for a role that may not read sales channels, and never stands for all channels, as it does in a draft.
- **`entry`** is the rich description, or `null` when there is none. It has all the keys of an entry in [the list of entries](#list-entries), of which the example leaves out some. Only here, its `draft` also has the original of its `fields`, and `block_types`, the type of each block in order.

The parameters have the form of [those for entries](#list-entries):

| Parameter | Finds |
| --- | --- |
| `q` | Products with these words where Medusa's own list looks for them, such as the title, the plain description and a variant's SKU |
| `id` | These products |
| `status` | Products whose description is `draft`, `published`, `changed`, `scheduled` or `schedule_failed`, as [for entries](#list-entries), or `none` for those without one |

`id` and `status` also take a list. `order` is `title` or `created_at`, with a `-` before it for descending, and the last created comes first when you leave it out. In a store with Medusa's roles and permissions, a role needs `product:read` and `storefront_content:read`, and `sales_channel:read` to get the `sales_channel_ids`.

### Translations

A draft has its translations beside the originals, by language code:

```json
{
  "title": "About us",
  "slug": "about-us",
  "fields": { "seo_title": "About" },
  "translations": {
    "de-DE": {
      "is_enabled": true,
      "slug": "ueber-uns",
      "title": { "value": "Über uns", "original": "About us" },
      "fields": { "seo_title": { "value": "Über", "original": "About" } }
    }
  },
  "blocks": [
    {
      "type": "hero",
      "locales": null,
      "fields": { "heading": "Hello" },
      "translations": {
        "de-DE": { "heading": { "value": "Hallo", "original": "Hello" } }
      }
    }
  ]
}
```

They are saved, published, restored and duplicated with the rest of the draft. A publish also writes them to Medusa's own translations, where the Store API reads them, and an unpublish or a delete removes them there.

- **`original`** is the text that the translation was made from. When it differs from the page's current text, the translation is out of date. Leave it out, and the server fills in the current text. To keep a translation as it is after the original has changed, send it without its `original`.
- **Everything is optional.** A text without a translation is in the original language, and an empty `value` is the same as none, so it is not stored.
- **Texts, rich text, images and links** can be translated. Other fields are the same in every language, and a translation of one is refused with the code `not_translatable`. So is one of a whole list: each of its items has its own `translations`, and the items and their order are the same in every language.
- **`slug`** is the page's address in the language. An empty one means the original's. Two pages that share a sales channel cannot have the same address in a language: a save warns with `slug_in_use`, and a publish is refused. `used_by` then has the `title` of the page that has it, and the `sales_channel_ids` that both are in, `null` for all. The path is `translations.de-DE.slug`, also when the German address is the original's and another page has it in German; give the page a German address of its own then. A language that is off, or that you removed from the store, keeps its addresses.
- **`is_enabled`** is `false` for a language that the page is not ready for: it gives a `404` there. A language is on when you leave it out.
- **A block's `locales`** is the list of languages that it is shown in, with `"original"` for the original, or `null` for all of them.
- **The languages are Medusa's.** For one that the store does not have, a save answers with the warning `unknown_locale`, and for your `defaultLocale` with `original_locale`. What you sent is kept.
- **Language codes** have one to three parts, such as `lv`, `de-DE` or `zh-Hans-CN`. Anything else is refused with `invalid_locale`, also in a block's `locales`, and one language twice in `translations` with `duplicate_locale`. More than 200 languages in one `translations` are refused with `too_many_locales`.
- **The whole draft** can be at most 4.5 MB, with the `original` of every translation. A larger one is refused with `too_large`.

#### Texts edited in Medusa

The texts of published pages are also in Medusa under Settings → Translations. A text that someone changes there is live at once, without the plugin's checks, and is not in the page's draft. When it is not valid, such as broken rich text or an unsafe link, visitors get the original. Every answer with one entry lists such texts in `medusa_edits`; a list of entries does not:

```json
{
  "medusa_edits": [
    {
      "path": "translations.de-DE.title",
      "locale": "de-DE",
      "published": "Über uns",
      "medusa": "Wir über uns"
    }
  ]
}
```

An empty text is one that is missing. `medusa_edits` is `null` when Medusa's texts could not be read, so that nobody knows; the rest of the answer is right, and a change that you sent is saved. A publish does not overwrite these texts unseen: it is refused with the code `changed_in_medusa` at each path, until the draft settles it. [The editor](#the-editor) offers that at the text. Through the API, there are these ways:

- **Keep Medusa's text:** save it as the translation's `value`.
- **Keep the draft's:** save the text from `medusa` as `replaces`, beside the `value`: `{ "value": "Über uns", "replaces": "Wir über uns" }`. An empty `value` removes the text. When the text changes in Medusa again after that, the publish is refused again. A publish uses `replaces` up, and the draft is returned without it. Load the draft again after a publish: a `replaces` in an older copy counts as a new decision.
- **Remove the block,** or the item of a list: its texts go with it.

Unpublishing a page also removes the texts that were changed in Medusa. A field that is switched off in Medusa's translation settings is served in the original, is not listed and does not stop a publish.

### Homepages

A store can have a default homepage, and each sales channel its own instead:

```json
{ "role": "homepage", "sales_channel_id": null, "entry_id": "sfentry_01…" }
```

Post this to `/admin/content/placements`. `sales_channel_id` is the channel, or `null` for the default, and has to be sent. The answer is `{ placement }`, with the same keys and an `id`. The change is live at once, without a publish.

- **The page must be live,** and in the channel. The default must be in all sales channels.
- **The default can be replaced but not removed.** A channel's own can be both.
- **Another page gets a new `id`.** Deleting with the `id` of a homepage that was replaced answers `404` and removes nothing. Posting the page that is already there keeps the `id`.
- **A homepage stays available.** Before you unpublish it, delete it or take it out of the channel, choose another page or remove the channel's own.
- **Each entry** in the admin API has `placements`, a list of `{ id, role, sales_channel_id }` that is empty for a page that is no homepage. That of [site settings](#site-settings-through-the-api) says whose they are.
- **A sales channel that is deleted in Medusa** loses its homepage. Its pages stay.

### Write a link

A field of the kind `link` takes an address, or a page, another entry, a product, a collection or a category by its id:

| Link | Leads to |
| --- | --- |
| `https://…`, `http://…`, `/contact`, `mailto:…`, `tel:…` | That address |
| `page:sfentry_01…` | A page, by the id of its entry |
| `post:sfentry_01…`, `post_category:sfentry_01…` | A post, or a category of posts, by the id of its entry |
| `shop_location:sfentry_01…` | An entry of [your store's own types](#your-own-content-types), by its type and its id |
| `product:prod_01…`, `collection:pcol_01…`, `category:pcat_01…` | One of Medusa's, by its id |

What it names has to exist when you publish; a save only warns. It does not have to be visible: [the Store API](#get-storecontententriestypeslug) gives no link to it until it is. A change of its address, or of whether it can be seen, needs no new publish, so refresh what you cache after [events of entries](#react-to-changes) and after Medusa's own of products, collections and categories. A link in a rich text can only be an address.

`GET /admin/content/links?link=page:sfentry_01…&link=product:prod_01…` tells what up to 100 such links lead to, in the order in which you ask:

```json
{
  "links": [
    {
      "link": "page:sfentry_01…",
      "kind": "page",
      "status": "available",
      "name": "About us",
      "url": "/about-us",
      "sales_channel_ids": null,
      "locales": {
        "de-DE": { "name": "Über uns", "url": "/ueber-uns", "is_enabled": true }
      }
    }
  ]
}
```

- **`status`** is `available` when visitors can get there. Otherwise it says why not: `not_live` for a page or another entry that is not published, `not_published` or `no_channel` for a product, `inactive` for a category that is not active or is internal, `inactive_above` for one below such a category, `unknown` when there is no such target, and `not_allowed` when the user's role may not read products, collections or categories, whichever it is. The last two have `null` for the `name` and the `url`. For a role that may not read sales channels, a product in none is `available`.
- **`sales_channel_ids`** are the only channels in which visitors can get there. `null` means that there is no such limit, or that the user's role may not read sales channels.
- **A page that is not live** is described as its draft is, with `null` for the `url` while it has no address. The homepage of all channels has the `url` `/`.

### Images

The media library has the images that content can use. The files are in Medusa's own file storage, and [a live store needs another one than the default](#file-storage).

To upload an image, send it as `file` in a multipart body, one in each request. The answer is `{ image }`:

```json
{
  "image": {
    "id": "sfimage_01…",
    "url": "https://files.example.com/….jpg",
    "name": "linen.jpg",
    "type": "image/jpeg",
    "size": 240133,
    "width": 1600,
    "height": 900,
    "alt": "",
    "translations": { "de-DE": "" },
    "usage_count": 0,
    "used_in": [],
    "earlier_versions": [],
    "created_at": "2026-12-25T10:00:00.000Z",
    "created_by": { "id": "user_01…", "name": "Anna Berg" }
  }
}
```

- **JPG, PNG, WebP, GIF and SVG** are accepted, up to 20 MB. The server finds out what a file is from its content, whatever its name says, and stores it as it was sent, under a name of its own.
- **`width` and `height`** are in pixels, as a browser shows the image. Both are `null` for an SVG that does not state them.
- **A file that is refused** gets a `400` with a `code`: `unsupported_image` for one that is not a whole image of these formats, `unsafe_svg` for an SVG with anything that is not known to be safe, such as a script, or `image_too_large`. Nothing of it is kept.
- **An image has no draft.** To change it, send any of `name`, `alt` and `translations`, as `{ "alt": "Linen", "translations": { "de-DE": "Leinen" } }`. What you leave out stays, and an empty text removes the translation. When two people change one text, the last one wins. Visitors get a new alt text at once, and [an event](#when-an-image-changes) names the live pages that use the image, as `used_in` counts them.
- **`translations`** has the alt text in each language of the store. It is also in Medusa, under Settings → Translations. A language that the store does not have is refused with the code `unknown_locale`, and your `defaultLocale` with `original_locale`, because its text is `alt`.
- **To use an image,** save its `id` in an image field of a draft, such as `seo_image`, or in a translation of one.
- **`used_in`** lists the entries that use it, as `{ id, type, product_id, collection_id, category_id, title, placements }` with the title of the draft, or the name of the product, the collection or the category that it is for. [Site settings](#site-settings-through-the-api) have no title, and their `placements` say whose they are. Listed are the entries whose draft names it, and those that are live with it. `usage_count` is their number. An image that was put into a live page through Medusa's own translations is not counted.
- **`earlier_versions`** lists the entries of which only earlier versions name it, with the same keys and the number of those versions as `count`. Restoring such a version after the image was deleted leaves a gap, which you have to fill before you publish.
- **An image in use cannot be deleted.** The answer is a `400` with `code: "image_in_use"`, a `message` and `used_in`.
- **An image that does not exist** can stay in a draft, for example after you restored a version. A save warns with the code `unknown_image` at the field, and a publish is refused with it, until you choose another image. In a language that the store does not have, and in your `defaultLocale`, it is only a warning.
- **Deleting** also removes the translations. When the file storage fails, the image is gone all the same, and the server's log names the file that is left over.

In a store with Medusa's roles and permissions, a role needs Medusa's permissions on files for this: `file:read`, `file:create` to upload, `file:update` to change an image and `file:delete`.

`GET /admin/content/images` returns `{ images, count, offset, limit }`, without `translations`, `used_in` and `earlier_versions`. Its parameters have the form of [those for entries](#list-entries): `q` for a text in the name, `type` with one or several, such as `image/png`, `is_used` with `true` or `false`, `created_at`, and `order` with `name` or `created_at`. The last uploaded comes first when you leave `order` out.

### Form messages

What visitors sent through a contact form. A role of Medusa needs the permission to read customers for the first two routes, and the one to delete them for the others.

| Route | What it does |
| --- | --- |
| `GET /admin/content/form-messages` | Lists the messages, the last one first |
| `GET /admin/content/form-messages/:id` | Returns one as `{ form_message }` |
| `DELETE /admin/content/form-messages/:id` | Deletes one for good, and returns `{ id, object: "form_message", deleted: true }` |
| `POST /admin/content/form-messages/batch` | Deletes [several](#delete-several), for good |

```json
{
  "form_messages": [
    {
      "id": "sfmessage_01…",
      "name": "Ilze Kalniņa",
      "email": "ilze@example.com",
      "message": "Do you still make the striped cushion?",
      "entry_id": "sfentry_01…",
      "entry_type": "page",
      "entry_title": "Contact us",
      "block_id": "sfcontact_01…",
      "locale": null,
      "sales_channel_id": "sc_01…",
      "created_at": "2026-12-22T10:04:00.000Z"
    }
  ],
  "count": 1,
  "offset": 0,
  "limit": 20,
  "keep_days": null
}
```

`keep_days` is [after how many days](#how-long-messages-are-kept) messages are deleted, or `null` for never. `entry_title` is the page's title when the message was sent, or the product's for a description. The page itself can be gone. `locale` is `null` for the original, and `sales_channel_id` when it is not known. The list takes `q`, which looks in the three texts and the page's title, `entry_id` and `sales_channel_id` with one value or several, `created_at` with `$gte`, `$gt`, `$lte` and `$lt`, `limit`, `offset`, and `order`: `created_at` or `name`, with a leading `-` for descending. With `fields=id`, the messages have only their `id`, and `limit` can be up to 10,000 in place of 100.

### Content types and blocks

`GET /admin/content/definitions` returns `{ content_types, block_types, menu_places }`, which is all that a form for an entry or a block needs. `menu_places` is [the option `menus`](#menus). This is the Hero, with two of its five fields:

```json
{
  "type": "hero",
  "label": "Hero",
  "description": "Large heading, text, image and a button",
  "is_enabled": true,
  "fields": [
    {
      "name": "button_label",
      "kind": "text",
      "label": "Button label",
      "required": false,
      "translatable": true
    },
    {
      "name": "button_link",
      "kind": "link",
      "label": "Button link",
      "required": false,
      "translatable": true
    }
  ],
  "together": [["button_label", "button_link"]]
}
```

- **`fields`** are in the order of the form. `name` is the key under `fields` in a draft.
- **`kind`** is `text`, `textarea`, `rich_text`, `link`, `image`, `boolean`, `date`, `select`, `number`, `products`, `collection`, `entries` or `list`. Later versions add more.
- **`item_label`** is only there for a `list`: what to call one of its items, such as `"Question"`.
- **`fields` of a `list`** are those of its items, in the same form. A block and a content type can have lists, and an item has none. A `required` list needs an item to publish, and it is never `translatable` itself.
- **`options`** is only there for a `select`: `[{ "value": "left", "label": "Left" }, …]`. An option can have a `description` too, a sentence that says what it does. A draft has the `value` of one of them, and the first one when you leave the field out. Any other value is refused.
- **`min`, `max` and `default`** are only there for a `number`, which is a whole one. A draft has the `default` when you leave the field out. A `number` can also have a `description`, which says what it counts.
- **`name_of`** is only there for the label of a menu's item, and `depth_field` for the list of its items: the link whose target gives the name when the label is empty, and the field that says how deep an item is.
- **`entry_type`** is only there for `entries`, such as the categories of a post: the type of the entries whose ids it has, at most 100.
- **`publish_day`** is only there, and `true`, for a `date` that a publish fills in when it is empty.
- **`only_when`** is only there for a field that counts just while another one of the same block or item has a certain value: `{ "field": "source", "value": "products" }`. Otherwise it is not `required` and not shown to visitors, but a draft keeps its value.
- **`required`** fields must be filled in to publish. A draft can leave them empty.
- **`together`** has groups of fields that must be all filled in or all empty to publish. A `required` field in a group is needed in any case, and is reported once, as `required`.
- **`description`** is a sentence that says what a block is for, or `null` when there is none.
- **`is_addressed`** is only there for a content type. It is `false` when its entries have no title, address and sales channels of their own, such as a product's description and the site settings.
- **`has_blocks`** is only there for a content type, and `false` for one without blocks.
- **`plural` and `path`** are only there for a content type. `plural` is the name for several entries of [your store's own types](#your-own-content-types), and `null` for the plugin's. `path` is where a storefront has the entries of a type, also those of the blog, and `null` for `page`, whose path is [`paths.page`](#paths), and for types without addresses.
- **`is_enabled`** is only there for a block. It is `false` for one that is [switched off](#switch-off-change-or-remove-a-block): a new one is refused, and one that a draft has can still be edited.

## React to changes

| Event | Sent when |
| --- | --- |
| `storefront_studio.entry.published` | An entry was published, also when it was live already |
| `storefront_studio.entry.unpublished` | A live entry was taken offline |
| `storefront_studio.entry.deleted` | An entry was deleted |
| `storefront_studio.placement.changed` | A homepage was set, replaced or removed |
| `storefront_studio.redirect.created`, `.updated` and `.deleted` | [A redirect](#redirects) was added, changed or deleted. Each has its `{ id }` |
| `storefront_studio.image.updated` | An alt text of an image was changed, in any language |
| `storefront_studio.form.submitted` | A visitor sent a message through a contact form |

The events of an entry have `{ id, type, product_id, collection_id, category_id, slug, locales }`. One of the three ids is there for an entry that is for such a record of Medusa, and its `slug` is `null`: refresh the record's page. A publish that changed the address adds `previous_slug`, so that a storefront can refresh both. The `slug` of a deleted entry is `null` when it was not live.

`locales` has the addresses in other languages, as `{ locale, slug }`, with `previous_slug` when a publish changed one. It lists the languages in which the page has an address of its own, or had one before the publish. In every other language the page is, and was, at the original's address, so refresh `slug` and `previous_slug` there. Languages that are off are listed too.

The `slug` of [site settings](#get-storecontentsettings) is always `null`, because they have no address: after an event with the `type` `settings`, refresh every page that shows them. Deleting a channel's own settings sends one too, and the default ones take over. The same goes for [menus](#get-storecontentmenusrole), with the `type` `menu`.

`EntryEvents` has the names:

```ts
// src/subscribers/refresh-storefront.ts
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { EntryEvents } from "medusa-plugin-storefront-studio/workflows"

type EntryEvent = {
  id: string
  type: string
  product_id: string | null
  collection_id: string | null
  category_id: string | null
  slug: string | null
  previous_slug?: string
  locales: { locale: string; slug: string; previous_slug?: string }[]
}

export default async function refreshStorefront({
  event: { data },
}: SubscriberArgs<EntryEvent>) {
  for (const { slug, previous_slug } of [data, ...data.locales]) {
    for (const address of [slug, previous_slug]) {
      if (address) {
        // Tell your storefront to fetch this address again, in every language.
      }
    }
  }
  if (data.product_id ?? data.collection_id ?? data.category_id) {
    // And here to fetch the page of that product, collection or category.
  }
}

export const config: SubscriberConfig = {
  event: Object.values(EntryEvents),
}
```

It is less work to refresh all content after each event, because one page's title and address can be in a menu or a link on every other. The [example subscriber](../../apps/store/src/subscribers/refresh-storefront.ts) does that, also after Medusa's own events of products, collections, categories, sales channels and translations, and the [React package](../storefront/README.md#cached-pages) says what the storefront needs for it.

`storefront_studio.placement.changed`, which is `PlacementEvents.CHANGED`, has `{ role, sales_channel_id, entry_id, previous_entry_id }`. A `sales_channel_id` of `null` is the default homepage. `entry_id` is `null` when a channel's own homepage was removed, and `previous_entry_id` when there was none before. After it, fetch these again:

- `/`;
- the addresses of both pages, because their `is_homepage` can change;
- the default homepage's own address, when `sales_channel_id` is not `null` and either id is. The channel then stops or starts using the default, so the `is_homepage` of that page changes there too. The event does not name the page: it is in `GET /admin/content/placements`, with the `role` `homepage` and a `sales_channel_id` of `null`, if there is a default.

After a publish, fetch `/` again too when the page is a homepage.

### When an image changes

An alt text is live as soon as it is saved, on every page that uses the image. `storefront_studio.image.updated`, which is `ImageEvents.UPDATED`, says where:

```json
{
  "id": "sfimage_01…",
  "entries": [
    {
      "id": "sfentry_01…",
      "type": "page",
      "product_id": null,
      "collection_id": null,
      "category_id": null,
      "slug": "about-us",
      "locales": [{ "locale": "de-DE", "slug": "ueber-uns" }]
    }
  ]
}
```

`entries` are the live entries that use the image, with the same keys as an entry's own event, so refresh their addresses in the same way, and `/` when one of them is a homepage. It is empty when no live page uses the image. A page that got the image through Medusa's own translations is left out, as it is in `used_in`.

An upload, a new name and a delete send no event. They change nothing that visitors see, except that a deleted image goes from a page that got it through Medusa's own translations. A text that someone changes in Medusa under Settings → Translations sends none either.

### When a message arrives

`storefront_studio.form.submitted`, which is `FormEvents.SUBMITTED`, has `{ id, entry_id, entry_type, block_id, locale, sales_channel_id }`. `id` is that of the message, `locale` is `null` for the original, and `sales_channel_id` is `null` when it is not known. What the visitor wrote is not in it, because an event bus can keep its events long after the message was deleted. Read it with the service, which returns `undefined` for a message that is gone:

```ts
const message = await container.resolve("storefrontStudio").findFormMessage(data.id)
```

## Check a page before it is published

The publish workflow has a hook, `validate`. It gets the entry's `id` and `type` and the `content` that is about to go live: `title`, `slug`, `sales_channel_ids`, `fields`, `translations` and `blocks`, as a save sends them. Throw a `MedusaError` to stop the publish; nothing is changed then. Medusa allows one handler for each hook.

```ts
// src/workflows/hooks/validate-entry.ts
import { MedusaError } from "@medusajs/framework/utils"
import { storefrontStudioPublishEntryWorkflow } from "medusa-plugin-storefront-studio/workflows"

storefrontStudioPublishEntryWorkflow.hooks.validate(async ({ type, content }) => {
  if (type === "page" && content.fields.seo_title === "") {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Add an SEO title before you publish."
    )
  }
})
```

## Check a form message before it is stored

`storefrontStudioSubmitFormWorkflow` has a hook `validate` too, for a captcha or a rule of your own. It gets the `place` of the form, with its `entry_id` and `block_id`, the `fields` with the visitor's `name`, `email` and `message`, and the `additional_data` that your storefront sent beside them. Throw a `MedusaError` to refuse the message: nothing is stored, and the storefront gets the error's message, so leave out of it what a visitor should not read. What the trap caught and what has wrong fields does not reach the hook. [The limit of the form](#the-limit-of-a-form) is counted after it, so a visitor who gets a `429` has used the token of a captcha and needs a new one to send again.

```ts
// src/workflows/hooks/validate-form-message.ts
import { MedusaError } from "@medusajs/framework/utils"
import { storefrontStudioSubmitFormWorkflow } from "medusa-plugin-storefront-studio/workflows"
import { isSolved } from "../../lib/captcha"

storefrontStudioSubmitFormWorkflow.hooks.validate(async ({ additional_data }) => {
  if (!(await isSolved(additional_data?.captcha))) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Solve the captcha first.")
  }
})
```

`isSolved` is your own code, which asks the captcha's service. To have the shape of `additional_data` checked before the hook, name it with [`additionalDataValidator`](https://docs.medusajs.com/learn/fundamentals/api-routes/additional-data) for the route `/store/content/forms/:entry_id/:block_id`, as for Medusa's own routes.

## Other workflows

The other changes are workflows too, exported from `medusa-plugin-storefront-studio/workflows`: `storefrontStudioCreateEntryWorkflow`, `storefrontStudioSaveDraftWorkflow`, `storefrontStudioDuplicateEntryWorkflow`, `storefrontStudioRestoreVersionWorkflow`, `storefrontStudioUnpublishEntryWorkflow`, `storefrontStudioDeleteEntryWorkflow`, `storefrontStudioSetPlacementWorkflow`, `storefrontStudioRemovePlacementWorkflow`, `storefrontStudioRemoveChannelPlacementsWorkflow`, `storefrontStudioUploadImageWorkflow`, which takes the file in base64, `storefrontStudioSaveImageWorkflow`, `storefrontStudioDeleteImageWorkflow`, `storefrontStudioCreateRedirectsWorkflow`, `storefrontStudioUpdateRedirectsWorkflow`, `storefrontStudioDeleteRedirectsWorkflow`, which each take several at once, `storefrontStudioImportRedirectsWorkflow`, which [waits to be confirmed](#import-redirects-from-a-file), `storefrontStudioDeleteFormMessageWorkflow`, `storefrontStudioDeleteFormMessagesWorkflow` for several, `storefrontStudioDeleteOldFormMessagesWorkflow`, which deletes what is past [`keepDays`](#how-long-messages-are-kept), and `storefrontStudioSubmitFormWorkflow`, which does not check whether the form is live. Use them, and not the plugin's service, to change content from your own code: they check it and send the events.

`storefrontStudioDeleteChannelEntryWorkflow` deletes the [site settings](#site-settings) of a sales channel that is gone. The plugin runs it by itself for each channel that is deleted in Medusa. Run it only for settings that were left over after an error. The server's log then names the channel:

```ts
const { result } = await storefrontStudioDeleteChannelEntryWorkflow(container).run({
  input: { role: "settings", sales_channel_id: "sc_01…" },
})
```

`result.deleted` is what was deleted, or `null`. It does nothing while the channel exists, and refuses a `role` such as `homepage`, whose page is not the channel's own.

`storefrontStudioDeleteRecordEntryWorkflow` does the same for what is for a product, a collection or a category that is gone. Its `input` is `{ type: "category", record_id: "pcat_01…" }`, with the id that the log names.

`storefrontStudioRemoveProductWorkflow` takes a product that is gone out of everything that is live, and returns `{ entry_ids }` with the entries that had it. Drafts keep it, with a warning. The plugin runs it for each product that is deleted in Medusa. Its `input` is `{ product_id: "prod_01…" }`.
