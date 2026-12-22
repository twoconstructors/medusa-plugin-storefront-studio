# Storefront Studio: first version spec

22 December 2026

## Goal and scope

A store owner installs one Medusa plugin, runs migrations, and builds a homepage, About, Contact and FAQ page in the Medusa admin. No separate CMS runs beside the store, and no content models have to be written first.

**In the first version**

- Pages with a slug, SEO fields, and separate draft and published content
- Site settings and navigation menus, with a different set per storefront where needed
- Rich product descriptions, edited from the product itself
- Several storefronts on one Medusa backend, each with its own homepage and pages
- Seven built-in blocks, plus custom blocks defined in code
- Live preview of the real storefront next to the editor
- Contact form submissions, stored in Medusa
- Translations for every page, with a slug per language
- A history of published versions, any of which can be restored as a draft

**Left for later**

- **Second release:** blog posts with categories, custom content types defined in code, content attached to Medusa’s categories and collections, and redirects from old slugs
- **After that:** scheduled publishing, content in Medusa’s store search, and blocks nested inside other blocks
- **Permissions:** at first, every admin user can edit content. Medusa’s own roles need a Medusa license key, so the plugin will support them but never require them.

The target is Medusa 2.25 or later, whose admin runs on React 19.

## How it compares with Mostra

[Mostra](https://github.com/mostrajs/cms) is the closest existing plugin and a strong developer toolkit. This plugin aims to be better for the people who edit pages: ready on install, translated, and previewed on the real site. The comparison is based on the code, documentation and specs of version 0.4.2. Mostra was not installed or run.

| Area | Mostra 0.4.2 | This plugin |
| --- | --- | --- |
| First page | Write models, an area table, a config and migrations | Install, migrate, create a page |
| Built-in blocks | None; each project defines its own | Seven, with example storefront components |
| New block type | New table and migration | Also a table and migration, but no shared area table to maintain |
| Content translations | Draft spec, with one slug for all languages proposed | First version, with a slug per language |
| Draft preview | Spec for a preview link; live preview “later, on demand” | Live preview beside the editor |
| Reordering blocks | Move up and move down | Drag, with keyboard support |
| New page | Save the page first, then add blocks | Add blocks straight away |
| Contact form | None found | Built in |
| Version history | Every save, up to 50, with restore | Every publish, with restore |
| Nested blocks | Yes, up to four levels by default | Lists inside a block; nesting later |
| Content types beyond pages | Any collection, with relations and filters | Settings, menus, product descriptions and blog ship with the plugin; developers can add their own types |
| Product descriptions | A content type the project defines, with a product picker; a draft spec moves editing to the product | On the Medusa product page and in a list of all products |
| Several storefronts | Not built in; any storefront key reads all published content | Pages, homepage and slugs by sales channel |
| Storefront code | Rich text renderer | Block renderer, rich text renderer and examples |

**What Mostra does well, and this plugin should match**

- **Server-side checks:** every rule is enforced on the server and mirrored in the admin.
- **Edit conflicts:** a save based on an older version is refused, and the editor is told who saved last.
- **Rich text:** links are checked for safety, and each field can limit its formatting.
- **Extension points:** other code can use its workflows, events and a validation hook.
- **Quality:** it has 287 test files, separate guides for developers and editors, and release notes that explain breaking changes.

**Where Mostra stays the better choice:** projects that need many custom content types with relations and filtering. This plugin also supports custom types, but without relations between them or filters on their fields.

## Data model

Everything an editor creates is an entry. One shared table holds what all entries have in common, each content type has a table for its own fields, and each block type has a table too. The plugin ships these models and their migrations, so a store gets them all by running `medusa db:migrate`.

| Table | Main columns | Purpose |
| --- | --- | --- |
| `storefront_studio_entry` | `type`, `title`, `slug`, `record_id`, an “all channels” switch, `published_at` | The published entry; `record_id` is the Medusa product it describes, if any |
| One per content type, such as `storefront_studio_page` | `entry_id` and the type’s own fields | Fields of pages, posts, categories, settings, menus and product descriptions |
| One per block type, such as `storefront_studio_hero` | `entry_id`, `rank`, `locales`, and the block’s own fields | The published blocks |
| One per list, such as `storefront_studio_faq_item` or `storefront_studio_menu_item` | `entry_id`, the parent’s id, `rank`, and the item’s fields | Items inside a block or a content type |
| `storefront_studio_entry_locale` | `entry_id`, `locale`, `slug`, `is_enabled` | The address in each translated language, and whether that language is live |
| `storefront_studio_entry_channel` | `entry_id`, `sales_channel_id` | The sales channels of an entry that is not in all channels |
| `storefront_studio_placement` | `role`, `sales_channel_id`, `entry_id` | Which entry a channel uses as its homepage, its settings, or a menu such as `menu:header` |
| `storefront_studio_post_category` | `entry_id`, `category_id` | The categories of a post |
| `storefront_studio_entry_version` | `entry_id`, `number`, `status`, `content`, `created_by` | The current draft and every published version |
| `storefront_studio_form_submission` | `entry_id`, `block_id`, `locale`, `sales_channel_id`, `data` | Messages sent through a contact form |

Drafts, publishing, version history, languages and sales channels are therefore built once and work the same for every type. A draft is one snapshot in `storefront_studio_entry_version`, holding the entry, its fields, its blocks and all translations. No public route reads it, except the preview with its token.

- **Publishing** is one workflow that writes the snapshot to the page and block tables, and its translations to Medusa’s Translation Module. If a step fails, the earlier steps are undone.
- **Database rules:** within a language, two entries of the same type that share a sales channel cannot have the same slug. A page and a post can. Each channel has at most one homepage, one set of settings and one menu per role.
- **Slugs** change on publish, like everything else on the page. The editor warns that the old address of a published page will stop working.
- **Sales channels** of a page also change on publish.
- **Unpublishing** takes a page offline in every language and channel, but keeps its draft, translations and version history. Its slug becomes free for other pages, so publishing it again repeats the slug check.
- **The homepage** changes at once, without a publish step, and only to a published page that is available in that channel. A page that is a homepage cannot be unpublished or deleted until another is chosen.
- **Simultaneous edits:** a save based on an outdated copy is refused, so two editors cannot silently overwrite each other.

### Decision: several storefronts through sales channels

Decided on 22 December 2026: the first version supports several storefronts on one Medusa backend, using Medusa’s sales channels. The storefront’s publishable API key already tells Medusa which channels it belongs to.

- **Pages** appear in every channel by default, or only in the channels an editor picks.
- **Homepage, site settings and menus:** one default each, which any channel can override with its own.
- **Slugs** can repeat between channels, so two storefronts can each have an `/about-us` page. A page in all channels shares every channel, so its slug cannot repeat.
- **Keys with several channels:** the storefront names the channel it wants with a `sales_channel_id` parameter. Without it, the API returns the default homepage, and refuses a slug that matches more than one page.
- **Stores with one channel** see no channel settings in the editor.

The slug rule spans several tables, so publishing enforces it under a lock, not a database index alone. Saving a draft only warns about a slug that is already in use.

### Languages

Translations are part of the first version. An editor picks a language in the page editor and translates the text fields in place, next to the preview in that language.

- **Layout is shared:** adding, moving or removing a block applies to every language. A block can also be limited to chosen languages.
- **Block models** decide which fields are translatable, through Medusa’s own translatable() setting. The editor reads it from the model. In the built-in blocks, text, rich text, images and links are translatable; numbers, products and layout settings are not.
- **Missing translations** fall back field by field to the default language, and the editor shows how many are missing.
- **Drafts cover translations too:** publishing makes all languages live together, and a language that isn’t ready can be switched off for that page.
- **Slugs** are set per language, such as `/about-us` and `/par-mums`.
- **Language links:** the Store API returns a page’s slug in every live language, for language switchers and search engine tags.

### Languages come from Medusa

The editor offers exactly the languages enabled under Medusa’s Settings → Store. The plugin has no language list of its own.

- **Adding a language** in Medusa makes it available in the page editor at once.
- **Removing a language** hides its translations but keeps them, so adding it back restores them. The plugin checks the store’s language list on every request, because Medusa itself goes on serving a removed language.
- **Languages missing from Medusa’s list:** Medusa 2.25.1 offers 52 languages, without Latvian or Estonian, and its admin cannot add more. The plugin’s `extraLocales` option adds them to Medusa’s list, and they are then enabled like any other.
- **No languages enabled** means the editor shows no language switcher.
- **Storefront requests** use the same `locale` parameter or `x-medusa-locale` header as products.

Medusa has no setting for which language the original text is written in. Its own translations treat the original as the fallback, and the plugin does the same. An optional `defaultLocale` option names that language, so the editor can label it and doesn’t offer it as a translation.

### Decision: our own translation screens, with Medusa’s kept

Decided on 22 December 2026: page translations are edited in the plugin’s own screens. Medusa’s Settings → Translations stays available and unchanged.

- **Page editor:** a language switcher shows the original text beside each field being translated, with the live preview in that language.
- **Page list:** each language shows what is translated, missing or out of date. Out of date means the original changed after it was translated, which the plugin tracks itself.
- **Drafts:** translations edited in the plugin stay in the page’s draft until it is published.
- **Medusa’s screen:** published page and block texts also appear there, and edits made there go live at once. Medusa’s code suggests that turning them off there would also stop them from being served, so the plugin does not hide them.
- **Conflicts:** if a text was changed in Medusa’s screen, the page editor shows the difference and asks which version to keep. Publishing never overwrites such a change silently. Fields switched off in Medusa’s translation settings are left out of this check.
- **Rich text** appears in Medusa’s screen as raw JSON, so it should be translated in the plugin’s editor. If a translation is broken there, the Store API returns the original text instead.

### Why one table per block type

Block fields are real columns, so Medusa’s Translation Module can translate them and its queries can filter and sort by them. The same foundation carries settings, menus, posts and product descriptions.

The Translation Module has no drafts: a saved translation is live at once. Keeping unpublished translations in the draft snapshot solves this, because they reach the module only on publish.

**Checked in a test app (Medusa 2.25.1)**

- A plugin’s models and migration were installed by `medusa db:migrate`, with no model or migration written in the store.
- A block model from the store’s own module could be attached to a shipped page and read by that page’s id, using one extra query.
- Both the shipped and the custom block were translated by Medusa’s Translation Module.
- A field that is empty in the original language stays empty even if it has a translation. The editor must therefore ask for the original text first.
- Deleting a page removed the shipped blocks, but left the custom block and all translations behind. The plugin’s delete workflow must remove them.

**What this design costs**

- A custom block needs a model and a generated migration in the store’s project.
- A store cannot add columns to a shipped block. It can switch that block off and use its own version instead.
- Published page texts also appear under Medusa’s Settings → Translations. An edit made there goes live at once, so the page editor must detect it and not overwrite it silently.
- Medusa saves each table’s list of translatable fields once, on first start. A translatable field added to an existing block later needs a small migration script, or its translations are not served. The plugin ships such scripts for its own blocks.

## Content types

The plugin ships six content types. The split between releases was decided on 22 December 2026: a homepage needs a header, a footer and good product pages before it needs a blog.

| Type | Own fields | Address | Blocks | Release |
| --- | --- | --- | --- | --- |
| Page | SEO fields | Slug | Yes | First |
| Site settings | Site name, logo, email, phone, footer text, announcement, social links, default SEO fields | None | No | First |
| Menu | A tree of items | None | No | First |
| Product description | Rich description | The product’s own | Yes | First |
| Post | Excerpt, cover image, author, date, categories, SEO fields | Slug | Yes | Second |
| Post category | Description | Slug | No | Second |

The shared tables are designed for all six from the start, so the second release only adds tables.

### Site settings

Site settings hold what every page of a storefront shares. They have drafts, versions and translations like a page, so a half-finished change never goes live. A storefront with its own settings uses that whole set, not a mix with the default. Settings are always served, even if the visitor’s language is switched off for them.

### Navigation menus

The storefront asks for a menu by its role, such as `header` or `footer`, and gets a finished tree in the visitor’s language.

- **Items** point to a page, a post, a post category, a product, a Medusa collection or category, or a web address. An item can also be a heading with no link.
- **Labels** default to the target’s own translated title, and an editor can write a different one.
- **Addresses** are looked up on each request. Changing a page’s slug never breaks a menu, and the menu needs no new publish.
- **Hidden targets:** an item whose target is unpublished, deleted or not sold in that channel is left out, together with the items under it.
- **Depth** is three levels at most, checked on the server.

### Blog posts and categories

A post is a page with an excerpt, a cover, an author, a date and any number of categories. Lists show the newest date first, with paging and a category filter.

- **Post categories** are separate from Medusa’s product categories, and form a flat list with no levels.
- **Date** is filled in on the first publish and can be changed. A future date does not delay publishing; that comes with scheduled publishing.
- **Deleting a category** removes it from its posts at once. A draft that still names it publishes without it.
- **Unpublishing a category** hides it on posts and as a filter, but the posts stay live.

### Decision: product descriptions are edited on the product

Decided on 22 December 2026: an editor opens the rich description from the Medusa product page, or from a list of all products in the Storefront section. Both open the same entry, and each product has only one.

- **What it holds:** a rich description, and optional blocks for the rest of the product page. It has drafts, translations, versions and live preview like a page.
- **Medusa’s own description stays** as plain text, for product cards, search and feeds. The first draft starts from it. The two are not kept in sync afterwards.
- **No rich description yet:** the storefront shows Medusa’s plain one. The products list shows which products have none, a draft or a published one.
- **Visibility follows the product:** the description of a draft product, or of one not sold in the storefront’s channel, is not served. One description covers all channels.
- **Deleting the product** deletes its description, versions and translations.

Two other ways were rejected. Separate product pages, where an editor picks the product, can leave a product with none or two. Formatted text in Medusa’s own field would show its code in search, feeds and Medusa’s form, and would have no drafts or preview.

### Custom content types

The plugin ships no other types, but a developer can add one, such as shop locations. It takes the same steps as a custom block: a model, a migration and a definition. The type then gets blocks, drafts, translations, sales channels and Store API routes without further code.

```ts
// src/modules/locations/models/location.ts
export const ShopLocation = model.define("shop_location", {
  ...entryColumns("sloc"),
  city: model.text().translatable(),
  phone: model.text().nullable(),
})

// medusa-config.ts, in the plugin's options
contentTypes: [
  defineContentType({
    type: "shop_location",
    label: "Shop locations",
    module: "locations",
    model: ShopLocation,
    fields: {
      city: field.text({ required: true }),
      phone: field.plain(),
    },
  }),
],
```

## Blocks

A block is a Medusa model plus a definition that describes its form. Built-in blocks ship with both. The definition also produces the server-side checks, so a custom block needs no admin code.

| Built-in block | Fields |
| --- | --- |
| Hero | Heading, text, image, button |
| Rich text | Formatted text |
| Image with text | Image, heading, text, image side, button |
| FAQ | Heading, list of questions and answers |
| Product grid | Heading, chosen products or one collection, limit |
| Contact form | Heading, intro, success message |
| Call to action | Heading, text, button |

A store adds a custom block in four steps: write the model, add it to a module in the store’s project, generate the migration with `medusa db:generate`, and register it in the plugin’s options. `blockColumns()` adds the columns every block needs. Its argument is the id prefix, which must be different for each block type: with a shared prefix, Medusa’s cache confuses one type with another.

```ts
// src/modules/blocks/models/testimonial.ts
export const Testimonial = model.define("testimonial", {
  ...blockColumns("testi"),
  quote: model.text().translatable(),
  author: model.text().nullable(),
  photo: model.text().nullable(),
})

// src/modules/blocks/index.ts
class BlocksService extends MedusaService({ Testimonial }) {}
export default Module("blocks", { service: BlocksService })

// medusa-config.ts
modules: [{ resolve: "./src/modules/blocks" }],

// medusa-config.ts, in the plugin's options
blocks: [
  defineBlock({
    type: "testimonial",
    label: "Testimonial",
    module: "blocks",
    model: Testimonial,
    fields: {
      quote: field.textarea({ required: true }),
      author: field.text(),
      photo: field.image(),
    },
  }),
],
disabledBlocks: ["call_to_action"],
```

- **Field types:** text, textarea, rich text, number, boolean, select, image, link, product, collection, and a repeatable list, which needs a table of its own.
- **Images** go through Medusa’s own file storage.
- **Products and collections** are stored as ids. The storefront loads them through Medusa’s normal product API, so prices and regions stay correct.
- **Rich text** is stored as structured JSON in a text column, not as HTML, which avoids injecting raw markup into the storefront.
- **Changed or removed blocks:** existing data is kept, and the editor flags blocks that no longer match their definition. Required fields are checked on publish, not on each draft save.

## Editing and live preview

The admin gets a Storefront section with a list for each content type and one full-screen editor. Blocks can be added, reordered, duplicated and removed on the left, and the real storefront shows the draft on the right. Site settings and menus are edited without a preview in the first release, and menus get a tree editor of their own.

The preview works like this:

1. The editor saves the draft automatically, shortly after typing stops.
2. The storefront’s preview route is open in a frame, with a short-lived token limited to that page.
3. After each save, the editor tells the frame to refresh.
4. The storefront loads the draft with the token and renders it with its normal components.

The preview therefore lags typing by about 0.8 seconds in the test app, 0.5 of them the autosave pause, but it works with server-rendered storefronts and shows exactly what visitors will see. Sending every keystroke to the frame would be faster, but every block would then need to render in the browser.

The storefront needs two things: a preview route, and a security header that lets the admin’s address show it in a frame. The plugin’s options set one storefront address, or one for each sales channel, and the editor can switch between them. Without an address, the editor works with no preview.

The editor sends the frame a new token before the old one expires. In Medusa’s starter storefront, every address begins with a country code, so its preview route sits under that code.

### Navigation in the admin

Medusa’s left menu gets one item, Storefront. Opening it replaces the whole left menu with the plugin’s own, the way Medusa’s Settings does.

| Group | Items |
| --- | --- |
| Website | Pages, Menus |
| Blog | Posts, Categories |
| Store | Product descriptions |
| Your content | Content types added by the store’s developer; hidden if there are none |
| Configuration | Site settings |

- **Address:** `/app/storefront` goes to `/app/storefront/pages` (proposed), and the open item is highlighted. Every section has its own address.
- **Way back:** an arrow at the top returns to Medusa’s main menu.
- **How it works:** Medusa has no official way for a plugin to replace the left menu. The plugin places its menu beside Medusa’s in the same column and hides Medusa’s while a Storefront page is open.
- **If Medusa changes its menu** and the plugin cannot find it, the plugin shows its own menu inside the page, next to the list. Nothing becomes unreachable.

This was tested in Medusa 2.25.1 on desktop and phone sizes, with 22 browser checks passed. Medusa’s user menu at the bottom of the column is not repeated in the plugin’s menu. Medusa’s layout customisation was not tested together with it.

### Admin components

The screens use Medusa’s own components, so the plugin looks like the rest of the admin.

| Need | Built with |
| --- | --- |
| Buttons, inputs, selects, tables, badges, messages | `@medusajs/ui` |
| Full-screen editor and action menus | `@medusajs/dashboard/components` |
| Icons | `@medusajs/icons` |
| Drag and keyboard reordering | dnd-kit, which Medusa’s admin also uses |
| Rich text editor | Tiptap, styled to match |
| Image upload | A small component of our own over Medusa’s upload API |

The plugin sets its own layout sizes with inline styles or its own stylesheet. In the test store, Medusa’s admin build skipped the plugin’s Tailwind classes that the admin does not already use.

## APIs and storefront

The storefront reads content through the public routes below. Admin routes cover creating, editing, publishing, unpublishing and deleting entries of any type, choosing the homepage, settings and menus of each channel, listing definitions, and reading submissions.

| Store route | Returns |
| --- | --- |
| `GET /store/content/home` | The published homepage of the storefront’s channel |
| `GET /store/content/settings` | The channel’s site settings |
| `GET /store/content/menus/:role` | A menu as a tree, with labels and addresses filled in |
| `GET /store/content/products/:product_id` | The rich description and blocks of one product |
| `GET /store/content/entries/:type` | A list without blocks, for sitemaps, static builds and the blog; posts can be filtered by category |
| `GET /store/content/entries/:type/:slug` | One published page, post, category or custom entry |
| `GET /store/content/preview/:id` | A draft, only with a valid preview token and never cached |
| `POST /store/content/forms/:entry_id/:block_id` | Accepts a contact form submission |

**Contact form.** A submission is validated, stored and announced as a Medusa event, and appears in the admin. If an email provider is set up in Medusa, the plugin can also notify an address set in its options. A hidden trap field catches simple bots. Submissions contain personal data, so admins can delete them.

**Storefront package.** A small React package maps each block type to a component you own:

```tsx
<ContentBlocks
  blocks={page.blocks}
  components={{ hero: Hero, faq: Faq, testimonial: Testimonial }}
/>
```

It also includes types, a rich text renderer and example components for Next.js. Storefronts on other frameworks can use the Store API directly.

**Caching.** Publishing and unpublishing emit an event with the entry’s type, and an example subscriber shows how to refresh the storefront’s cached pages. Menus must be refreshed after any of these events and after product changes, because they show other entries’ titles and addresses.

## Validation

The design holds. On 22 December 2026 a rough version of the plugin was installed as a package in a new Medusa 2.25.1 store and tested through its API and in a browser. The checks passed on a production build once the rules below were in place.

| Area | What was confirmed |
| --- | --- |
| Install and upgrade | Tables arrive through `medusa db:migrate`, and a second plugin version adds a column and a translated field |
| Publishing | Drafts stay private; a publish that fails at the last step leaves the live page, blocks and translations as they were |
| Slugs | Changes wait for publish; when two servers publish the same slug at once, one wins and the other is refused |
| Unpublish, homepage, delete | The rules in this spec, including clean-up of custom blocks and translations |
| Sales channels | Pages, slugs and homepages by channel, and keys with several channels |
| Languages | Built-in blocks, custom blocks, FAQ items and rich text; edits made through Medusa’s translation API are detected |
| Editor | Medusa’s components, rich text, mouse and keyboard reordering, and a custom block with no admin code |
| Live preview | A Next.js storefront on another address, without reloading or losing the scroll position; other sites cannot show it in a frame |
| Contact form | Validation, storage, the event and the trap field |

**Rules the build must follow**

- Publishing locks slugs in PostgreSQL itself. Medusa’s default lock works inside one server process only.
- Blocks keep their ids when a page is republished, because translations and contact forms point to them.
- Tables are written through Medusa’s generated service methods with events on, or Medusa’s translation screen can show old text when caching is on.
- The plugin sends its own “changed by someone else” response. Medusa replaces the text of standard conflict errors with a general one.
- The plugin template needs Vite 8, React 19 and TypeScript declarations turned on before its admin screens and helpers build for a store.

### Content types

The shared entry design holds for all six types and one custom type. It was tested on 22 December 2026 in a second new Medusa 2.25.1 store, on a production build: 41 API checks and 13 browser checks passed.

| Area | What was confirmed |
| --- | --- |
| Site settings | A default and a channel’s own set, translations, social links; saved drafts stay private |
| Menus | Every kind of item, translated labels, changed slugs, hidden targets, and the depth, loop and missing-parent checks |
| Posts and categories | Order, paging, category filter in two languages, channels, and deleted or unpublished categories |
| Product descriptions | One entry even when opened eight times at once on two servers; hidden for draft products and other channels; clean-up when the product is deleted |
| Product editing | From the product page and the products list, with live preview, a block, a translation and publishing |
| Custom type | Routes, blocks and translations with no extra API or admin code; a failed publish left the live entry as it was |

**Rules this adds for the build**

- Every table that belongs to an entry carries `entry_id`, list items included. One routine can then write, undo and clean up any type.
- The products list in the Storefront section needs a name other than “Products”, because Medusa’s own menu item has that name.
- Test the replaced left menu against each new Medusa release, because it relies on how Medusa builds its own.

**Not tested yet:** real hosting over HTTPS, renewing the preview token, the `extraLocales` option itself, the product and image pickers, the menu tree editor, the category picker on posts, “out of date” translation marks, notification emails, and the storefront React package. The contact form, restoring a version and the detection of edits made in Medusa’s translation screen were tested on the earlier page-only tables, not on the shared ones.

## Build order

The preview works in the test app but has not run on real hosting, so a rough version of it still comes early.

1. **Foundation:** the repository and development setup, the shared entry tables, the page type, admin and store routes, sales channel rules, publishing, unpublishing and version history.
2. **First full path:** hero and rich text blocks, a basic editor with a language switcher, and live preview in a Next.js storefront.
3. **All blocks:** the remaining built-in blocks, custom blocks, drag reordering, and product and image pickers.
4. **Product descriptions:** the section on the product page, the products list, and preview on the storefront’s product page.
5. **Site settings and menus:** the settings form, the menu tree editor, and a choice of set per channel.
6. **Contact form:** submissions, notification and spam trap.
7. **First release:** guides for developers and editors, accessibility checks, and the first npm release.
8. **Second release:** posts, post categories and the blog list, then custom content types, content on Medusa’s categories and collections, and redirects.

## Development setup

The plugin is developed on its own, without any real store. The repository uses Medusa’s standard plugin workflow, plus two small apps to test against.

| Folder | Contents |
| --- | --- |
| `packages/plugin` | The plugin, created with `create-medusa-app --plugin` |
| `packages/storefront` | The React package for storefronts |
| `apps/store` | A standard Medusa store with demo products, several languages and two sales channels |
| `apps/storefront` | A Next.js storefront for the live preview |

- **Daily work:** `medusa plugin:develop` rebuilds the plugin on each change and passes it to the test store.
- **Database:** PostgreSQL runs in Docker, so a contributor needs only Node.js and Docker.
- **Tests:** unit tests, API tests with Medusa’s test tools, and browser tests of the editor, all run on every pull request.
- **Releases:** MIT license, public npm package, and a changelog with upgrade notes.

## Risks

- **Preview in a frame** depends on each storefront’s security headers and hosting. It worked between two addresses on one machine; step 2 repeats that on real hosting before more is built on it.
- **Medusa updates** can affect admin extensions, so the test store should run against each new release.
- **Form spam** may get past a trap field. A rate limit or captcha may be needed before a public launch.
- Mostra moves fast: it published 14 npm releases in its first month, and translations and preview are already specified there.

## Open questions

- [x] What is the plugin called? This also sets the npm package name and the table prefix.

  Storefront Studio, with the admin menu item “Storefront”. The npm package is `medusa-plugin-storefront-studio`, and every table starts with `storefront_studio_`.
