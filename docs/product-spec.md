# Storefront Studio: product spec

Written on 22 December 2026 for the first version, and changed with each release since. What comes next is in the [roadmap](plan/ROADMAP.md).

## Goal and scope

A store owner installs one Medusa plugin, runs migrations, and builds a homepage, About, Contact and FAQ page in the Medusa admin. No separate CMS runs beside the store, and no content models have to be written first.

**In the first version**

- Pages with a slug, SEO fields, and separate draft and published content
- Site settings and navigation menus, with a different set per storefront where needed
- Rich product descriptions, edited from the product itself
- Several storefronts on one Medusa backend, each with its own homepage and pages
- Seven built-in blocks, plus custom blocks defined in code
- Live preview of the real storefront next to the editor
- A media library for the images used in content
- Contact form submissions, stored in Medusa
- Translations for every page, with a slug per language
- A history of published versions, any of which can be restored as a draft

**Left for later**

- **Second release:** blog posts with categories, custom content types defined in code, content attached to Medusa’s categories and collections, redirects from old slugs, and addresses with slashes
- **Third release:** Medusa 2.23 and 2.24, scheduled publishing, redirects that an editor types, a note about newer versions, and a join table for the products of a grid
- **Fourth release:** what the audit before 0.3.0 found: a limit and an end date for form messages, deleting several redirects or messages at once, a permission for content in stores with Medusa’s roles, and smaller files in the code
- **After that:** content in Medusa’s store search, and blocks nested inside other blocks
- **Permissions:** in a store with Medusa’s roles, a role needs the permission `storefront_content` to open and change content, from 0.4.0 on. Medusa’s own roles need a Medusa license key, so the plugin supports them but never requires them.

The target is Medusa 2.23 or later, whose admin runs on React 19. Releases are tested on the newest version, 2.23.0 and 2.24.1.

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
| `storefront_studio_entry` | `type`, `title`, `slug`, `record_id`, an “all channels” switch, `published_at` | The published entry; `record_id` is the Medusa product, collection or category it describes, if any |
| One per content type, such as `storefront_studio_page` | `entry_id` and the type’s own fields | Fields of pages, posts, post categories, settings, menus, product descriptions, and the content of collections (`storefront_studio_collection_content`) and categories (`storefront_studio_category_content`) |
| `storefront_studio_post_in_category` | `entry_id`, `category_id`, `rank` | The categories of a live post, in order |
| `storefront_studio_product_in_entry` | `entry_id`, `reference`, `reference_id`, `field`, `product_id`, `rank` | The products that live content shows, in order, also in a store’s own blocks and types. `reference_id` is the block or the item that has the field |
| One per block type, such as `storefront_studio_hero` | `entry_id`, `rank`, `locales`, and the block’s own fields | The published blocks |
| One per list, such as `storefront_studio_faq_item` or `storefront_studio_menu_item` | `entry_id`, the parent’s id, `rank`, and the item’s fields | Items inside a block or a content type |
| `storefront_studio_entry_locale` | `entry_id`, `locale`, `slug`, `is_enabled` | The address in each translated language, and whether that language is live |
| `storefront_studio_entry_channel` | `entry_id`, `sales_channel_id` | The sales channels of an entry that is not in all channels |
| `storefront_studio_placement` | `role`, `sales_channel_id`, `entry_id` | Which entry a channel uses as its homepage, its settings, or a menu such as `menu:header` |
| `storefront_studio_old_address` | `entry_id`, `locale`, `slug`, and when it stopped | The addresses that an entry had while it was published, which lead to where it is now |
| `storefront_studio_redirect` | `path`, `sales_channel_id`, and a target or a `url` | The redirects that an editor types or imports |
| `storefront_studio_entry_version` | `entry_id`, `number`, `status`, `content`, `starts_at`, `ends_at`, `refusal`, `created_by` | The current draft, a scheduled version and every published one, as the `status` `draft`, `scheduled` or `published`, with the title, the address and who last edited it, so lists can search and sort |
| `storefront_studio_form_submission` | `entry_id`, `entry_type`, `entry_title`, `block_id`, `locale`, `sales_channel_id`, `name`, `email`, `message` | Messages sent through a contact form, with the page’s title, so a message still makes sense after the page is deleted |
| `storefront_studio_entry_translation` | `entry_id`, `locale`, how many texts are missing or out of date, and whether the language is on in the draft | The Translations column and filter in the lists, updated on every save |
| `storefront_studio_image` | `file_id`, `url`, `name`, `type`, `size`, `width`, `height`, `alt`, `created_by` | The media library, one row per image |
| `storefront_studio_image_usage` | `image_id`, `entry_id`, `version_id` | Which draft and published versions use an image |

Drafts, publishing, version history, languages and sales channels are therefore built once and work the same for every type. A draft is one snapshot in `storefront_studio_entry_version`, holding the entry, its fields, its blocks and all translations. No public route reads it, except the preview with its token.

- **Publishing** is one workflow that writes the snapshot to the page and block tables, and its translations to Medusa’s Translation Module. If a step fails, the earlier steps are undone.
- **Database rules:** within a language, two entries of the same type that share a sales channel cannot have the same slug. A page and a post can. Each channel has at most one homepage, one set of settings and one menu per role.
- **Slugs** change on publish, like everything else on the page. The old address then leads to the new one, in every language: the Store API says where the page is now, and the storefront redirects (record 0019). An address can have slashes, such as `about/team`.
- **Sales channels** of a page also change on publish.
- **Unpublishing** takes a page offline in every language and channel, but keeps its draft, translations and version history. Its slug becomes free for other pages, so publishing it again repeats the slug check.
- **The homepage** changes at once, without a publish step, and only to a published page that is available in that channel. A page that is a homepage cannot be unpublished or deleted until another is chosen.
- **A homepage’s address:** it keeps one of its own, such as `/home` or `/wholesale`, and the storefront also opens it at `/`. The Store API marks it with `is_homepage`, so the storefront can send visitors from one address to the other.
- **Duplicating** a page makes a new draft with the same blocks, translations and settings. It gets a free address and is never a homepage.
- **Deleting** a page asks the editor to type its title first.
- **Simultaneous edits:** a save based on an outdated copy is refused, so two editors cannot silently overwrite each other.

### Decision: several storefronts through sales channels

Decided on 22 December 2026: the first version supports several storefronts on one Medusa backend, using Medusa’s sales channels. The storefront’s publishable API key already tells Medusa which channels it belongs to.

- **Pages** appear in every channel by default, or only in the channels an editor picks.
- **Homepage, site settings and menus:** one default each, which any channel can override with its own.
- **Slugs** can repeat between channels, so two storefronts can each have an `/about-us` page. A page in all channels shares every channel, so its slug cannot repeat.
- **Keys with several channels:** the storefront names the channel it wants with a `sales_channel_id` parameter. Without it, the API returns the default homepage, and refuses a slug that matches more than one page.
- **Stores with one channel** see no channel settings in the editor, and no channel column or filter in the lists.

The slug rule spans several tables, so publishing enforces it under a lock, not a database index alone. Saving a draft only warns about a slug that is already in use.

### Languages

Translations are part of the first version. An editor picks a language in the page editor and translates the text fields in place, next to the preview in that language.

- **Layout is shared:** adding, moving or removing a block applies to every language, and is done in the original language only. Translators change texts.
- **Show in languages:** a block can be limited to chosen languages, the original included. By default it shows in all of them, also ones added later. Once languages are chosen by hand, a new one is left out until it is ticked. A hidden block keeps its translations, and its original text is still required.
- **Block models** decide which fields are translatable, through Medusa’s own translatable() setting. The editor reads it from the model. In the built-in blocks, text, rich text, images and links are translatable; numbers, products and layout settings are not. An image or a link stays the same as in the original unless the editor changes it for one language, and never counts as missing.
- **Missing translations** fall back field by field to the default language, and the editor shows how many are missing.
- **Drafts cover translations too:** publishing makes all languages live together, and a language that isn’t ready can be switched off for that page.
- **A language that is switched off** gives “page not found” for that page. The original language is always live. A homepage never disappears: it shows the original text instead. Settings and menus do the same, and a product falls back to Medusa’s plain description.
- **Slugs** are set per language, such as `/about-us` and `/par-mums`.
- **No slug in a language** means the page uses the original one there.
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
- **Page list:** one Translations column sums up all languages as “All ready”, “1 of 2 ready” or “Not started”. A language with missing or outdated texts is not ready, and one that is switched off is not counted. A tooltip names only the languages that need work; the status of each language is in the editor.
- **Out of date** means the original changed after it was translated. The draft keeps the original text that each translation was made from, so the editor can show the old wording. “Still correct” clears the mark without changing the translation.
- **Drafts:** translations edited in the plugin stay in the page’s draft until it is published.
- **Medusa’s screen:** published page and block texts also appear there, and edits made there go live at once. Medusa’s code suggests that turning them off there would also stop them from being served, so the plugin does not hide them.
- **Conflicts:** if a text was changed in Medusa’s screen, the page editor shows both versions, without a date or an author, and asks which one to keep. That includes texts in a language that the store has removed, which stop a publish too. Publishing never overwrites such a change silently. Fields switched off in Medusa’s translation settings are left out of this check.
- **Rich text** appears in Medusa’s screen as raw JSON, so it should be translated in the plugin’s editor. If a translation is broken there, the Store API returns the original text instead.

### Why one table per block type

Block fields are real columns, so Medusa’s Translation Module can translate them and its queries can filter and sort by them. The same foundation carries settings, menus, posts and product descriptions.

The Translation Module has no drafts: a saved translation is live at once. Keeping unpublished translations in the draft snapshot solves this, because they reach the module only on publish.

**Checked in a test app (Medusa 2.25.1)**

- A plugin’s models and migration were installed by `medusa db:migrate`, with no model or migration written in the store.
- A block model from the store’s own module could be attached to a shipped page and read by that page’s id, using one extra query.
- Both the shipped and the custom block were translated by Medusa’s Translation Module.
- Medusa never translates a field that has no value (`null`) in the original language, but it does translate an empty text. The plugin stores an empty optional text as an empty text, so its Store API returns a translation also when the original is empty.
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
| Post category | Description, SEO fields | Slug | No | Second |

The shared tables are designed for all six from the start, so the second release only adds tables.

### Site settings

Site settings hold what every page of a storefront shares. They have drafts, versions and translations like a page, so a half-finished change never goes live. A storefront with its own settings uses that whole set, not a mix with the default. A new set starts as a copy of the default or empty, and takes over when it is first published. Settings are always served, even if the visitor’s language is switched off for them.

Below the form, a card names the installed version of the plugin and a newer one, with the changelog. The server asks npm for it at most once a day and only when the screen is opened, sends nothing but the package’s name, and `updateCheck: false` switches it off.

They are edited in a form of its own, a page of the Storefront section without a preview. Its groups are the shop, contact, the announcement, social links, and search engines and sharing. Looking at it stores nothing; the first change creates the default set. Saving, publishing by way of a summary, the list of problems, a conflict and leaving work as in the editor. Undo and Redo have only their keys there.

In another language, the form has what can be translated, each beside its original. That includes the address of a social link, while the links themselves are the same in every language. A language is switched on or off in the summary, and a text that was changed in Medusa has the same choice as in the editor. **History** opens a drawer with the published versions. As there is no preview, the chosen one says what restoring it would change in the draft.

In a store with several sales channels, a bar above the form chooses whose settings are open and says which channels use them. “Add for a channel” makes a set for a channel that has none, and what was typed in the open form is saved first. A channel whose set is not published yet still uses the default. “Delete these settings” takes a channel’s set away for good, and the default takes over at once; the default itself cannot be deleted. A set also goes when its channel is deleted in Medusa. A store with one channel sees none of this, unless a set of a channel is left from before, or it is not known how many channels there are, because they could not be loaded or the editor’s role may not see them. Without the permission to see sales channels, the sets are shown without names, and none can be added.

### Navigation menus

The storefront asks for a menu by its role, such as `header` or `footer`, and gets a finished tree in the visitor’s language.

- **Items** point to a page, a post, a post category, a product, a Medusa collection or category, or a web address. An item can also be a heading with no link.
- **Labels** default to the target’s own translated title, and an editor can write a different one.
- **Addresses** are looked up on each request. Changing a page’s slug never breaks a menu, and the menu needs no new publish. The address patterns in the plugin’s options turn a target into a full path.
- **Hidden targets:** an item whose target is unpublished, deleted, switched off in that language or not available in that channel is left out, together with the items under it. The menu editor shows the reason.
- **Depth** is three levels at most, checked on the server.
- **Places:** the roles that editors can choose from are listed in the plugin’s options, with `header` and `footer` as the default.
- **A new menu** starts empty or as a copy of another. It is for one sales channel, or for all channels without their own, and takes over when it is first published.
- **The page of a menu** shows its place, who uses it, and its items as rows that are dragged up, down and sideways, by mouse, finger or keyboard, with everything under them. An item is changed in a drawer. In another language, that drawer has its label and its link beside the original, and what visitors see in each language, while adding, moving and removing stay in the original. The history is a drawer too, as for the site settings.

### Redirects

Old addresses that no page of ours ever had, such as those of an earlier shop, lead to content, a product, a collection, a category or a typed address. Record [0025](adr/0025-typed-redirects.md) has the decisions.

- **The list** shows each old address, where it leads, its sales channels and whether it works: "Active", "Page is live here", when visitors see what is live at the address and not the redirect, or "Target is offline". It can be searched, and filtered by kind of target and by sales channel.
- **The drawer** takes a whole old link and keeps the part after the domain. It warns of something live at the address before it is saved, and shows what visitors open and what they see.
- **An import** of a CSV file says first what it would add and change and which lines it leaves out, and why. Nothing changes until it is confirmed. Importing the same file again adds nothing twice.
- A redirect counts at once. It has no draft and no history.

### Blog posts and categories

A post is a page with an excerpt, a cover, an author, a date and any number of categories. Lists show the newest date first, with paging and a category filter. Record [0022](adr/0022-the-blog.md) has the decisions.

- **Post categories** are separate from Medusa’s product categories, and form a flat list with no levels.
- **Date** is filled in on the first publish, with the editor’s own day, and can be changed. A future date does not delay publishing; for that, [schedule the publish](plan/D25.md).
- **Deleting a category** removes it from its posts at once. A draft that still names it publishes without it.
- **Unpublishing a category** hides it on posts and as a filter, but the posts stay live.
- **Category form:** the drawn drawer shows only a name, address and description. A category also has languages, sales channels, SEO fields and history, so it is edited in the page editor without blocks.

### Decision: product descriptions are edited on the product

Decided on 22 December 2026: an editor opens the rich description from the Medusa product page, or from a list of all products in the Storefront section. Both open the same entry, and each product has only one.

- **On the product’s page,** the section “Storefront description” shows the status of the rich description, the start of its text, its blocks, its translations, and who edited it when. “Edit” opens the editor, which leads back to that page, or to the list when the product is gone or the description was deleted before the editor could load it. Without a rich description, the section says that visitors get Medusa’s plain one, and has “Write description”.
- **In the list,** the name of a product with a rich description opens the editor. For any other product, “Write description” in its menu begins the first draft, so that looking at a product never does.
- **What it holds:** a rich description, and optional blocks for the rest of the product page. It has drafts, translations, versions and live preview like a page.
- **Medusa’s own description stays** as plain text, for product cards, search and feeds. The first draft starts from it. The two are not kept in sync afterwards.
- **No rich description yet:** the storefront shows Medusa’s plain one. The products list shows which products have none, a draft or a published one.
- **Visibility follows the product:** the description of a draft product, or of one not sold in the storefront’s channel, is not served. One description covers all channels.
- **Deleting the product** deletes its description, versions and translations.

Two other ways were rejected. Separate product pages, where an editor picks the product, can leave a product with none or two. Formatted text in Medusa’s own field would show its code in search, feeds and Medusa’s form, and would have no drafts or preview.

### Custom content types

The plugin ships no other types, but a developer can add one, such as shop locations. It takes the same steps as a custom block: a model, a migration and a definition. The type then gets a list and an editor under "Your content", drafts, translations, sales channels, a preview, links to its entries and Store API routes without further code. Its decisions are in [record 0020](adr/0020-custom-content-types.md).

```ts
// src/modules/locations/models/shop-location.ts
export const ShopLocation = model
  .define("shop_location", {
    ...entryColumns("shoploc"),
    address: model.text().translatable(),
    photo: model.text().translatable().default(""),
    opened_on: model.text().default(""),
  })
  .indexes([{ on: ["entry_id"], unique: true }])

// medusa-config.ts, in the plugin's options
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

## Blocks

A block is a Medusa model plus a definition that describes its form. Built-in blocks ship with both. The definition also produces the server-side checks, so a custom block needs no admin code.

| Built-in block | Required to publish | Optional |
| --- | --- | --- |
| Hero | Heading | Text, image, button |
| Rich text | Formatted text: two heading levels, bold, italic, lists and links |  |
| Image with text | Image, heading, text, image side | Button |
| FAQ | Questions with plain-text answers | Heading |
| Product grid | Chosen products in order, or one collection; limit | Heading |
| Contact form | Heading, message after sending | Intro |
| Call to action | Heading, button | Text |

A store adds a custom block in four steps: write the model, add it to a module in the store’s project, generate the migration with `medusa db:generate`, and register it in the plugin’s options. The storefront then needs a component for it. The plugin’s README has a guide for all of it, also for adding a translated field later and for retiring a block. `blockColumns()` adds the columns every block needs. Its argument is the id prefix, which must be different for each block type: with a shared prefix, Medusa’s cache confuses one type with another. The helpers `blockColumns`, `itemColumns`, `defineBlock` and `field` come from `medusa-plugin-storefront-studio/blocks`. A wrong definition stops the start of the server, with a message that names it. So does a model that the module’s service does not have, or that is not in a file directly in the module’s folder `models`, because the plugin reads and writes the block’s rows through that module.

```ts
// src/modules/blocks/models/testimonial.ts
export const Testimonial = model
  .define("testimonial", {
    ...blockColumns("testi"),
    quote: model.text().translatable(),
    author: model.text().translatable().default(""),
    photo: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])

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
disabledBlocks: ["call_to_action"],
```

- **Field types:** text, textarea, rich text, number, boolean, select, image, link, one product or an ordered list of them, collection, and a repeatable list, which needs a table of its own.
- **Images** come from the media library. A block stores the image’s id, and the Store API returns its address, alt text and size.
- **Products and collections** are stored as ids. The storefront loads them through Medusa’s normal product API, so prices and regions stay correct. The editor chooses up to 100 products in a drawer with search, filters and sorting, in the order in which they are ticked. Drafts can be chosen, and are marked. One that is deleted in Medusa later goes from the live page, stays in the draft, says so, and must be taken out before the next publish.
- **Rich text** is stored as structured JSON in a text column, not as HTML, which avoids injecting raw markup into the storefront.
- **Changed or removed blocks:** existing data is kept, and the editor flags blocks that no longer match their definition. What no longer matches can stay in a draft but not be added or changed, and visitors never see it. A publish is refused until it is put right or taken out, except for a field that was removed, which the publish leaves out. Required fields are checked on publish, not on each draft save.
- **Such content in the editor:** a block that was removed from the code says so in its row. It can be opened to copy what is in it, moved and removed. A field that was removed is named in its block, with its texts to copy and a way to take it out. A value that does not fit is marked at its field, also when the field is of another kind now, and can be replaced or taken out. Nothing of this stops the draft from being saved. The list after a refused publish leads to each of them, and duplicating a block leaves them out.
- **Switched-off blocks:** a block in `disabledBlocks` cannot be added any more, also not by duplicating one. The ones on pages stay, and can be edited and published.
- **In the “Add block” drawer,** a store’s own blocks are in a group of their own, “Your blocks”, with one icon and one drawing for all of them.
- **In the editor**, a closed block shows its first text field as a summary, or, when it is empty or a publish was refused for it, the required field that is missing. The number of chosen products follows it. A custom block can set a description for the “Add block” drawer and its own field labels.

## Media library

The first release has a library for every image used in content. The files stay in Medusa’s file storage. Medusa 2.25.1 can store and delete files but cannot list them, and its admin has no library, so the plugin keeps its own table.

- **Adding images:** from the Media page or from the image picker, several at once. JPG, PNG, WebP, GIF and SVG are accepted, up to 20 MB each. The server reads the type from the file itself and refuses an SVG that contains scripts.
- **Alt text** belongs to the image and is written once for every place that uses it. It is translated in the library, falls back to the original, and is never required to publish.
- **No draft:** a change to alt text goes live as soon as it is saved, wherever the image is used.
- **Used in:** each image lists the pages, products and settings that use it, in live content or a draft, in any language and also in custom blocks. Settings of one sales channel say which one.
- **Deleting** removes the file for good. The server refuses it while live content or a draft uses the image. If only earlier versions do, the editor is warned that restoring one will leave a gap.
- **Left out:** folders, videos and other files. Product photos stay with their products in Medusa.

## Editing and live preview

The admin gets a Storefront section with a list for each content type and one full-screen editor. Blocks can be added, reordered, duplicated and removed on the left, and the real storefront shows the draft on the right. Site settings and menus are edited without a preview in the first release, and menus get a tree editor of their own.

The preview works like this:

1. The editor saves the draft automatically, shortly after typing stops.
2. The storefront’s preview route is open in a frame, with a short-lived token limited to that page.
3. After each save, the editor tells the frame to refresh.
4. The storefront loads the draft with the token and renders it with its normal components.

The preview therefore lags typing by about 0.8 seconds in the test app, 0.5 of them the autosave pause, but it works with server-rendered storefronts and shows exactly what visitors will see. Sending every keystroke to the frame would be faster, but every block would then need to render in the browser.

The storefront needs two things: a preview route, and a security header that lets the admin’s address show it in a frame. The plugin’s options set one storefront address, or one for each sales channel. Without an address, the editor works with no preview.

The editor sends the frame a new token before the old one expires, and keeps trying if the connection is lost. The preview then comes back by itself, for example after a laptop has slept. In Medusa’s starter storefront, every address begins with a country code, so its preview route sits under that code.

- **Choosing a storefront:** the selector in the top bar changes only the preview, not the page. It lists the storefronts whose channels show the page, and is hidden when there is only one or no preview. On a phone it is above the preview, in place of the bar with the address and the buttons.
- **The widths** are 768 pixels for a tablet, 390 for a phone, and for a desktop all the room beside the form, so that the storefront shows what it has for that width.
- **While a page has no blocks,** the preview says that blocks show up there, in place of the storefront.
- **When a storefront does not answer** within 10 seconds, its place says so, with what to check, and the page can still be edited and published.
- **Earlier versions:** History shows them in the same preview, so a token can name a version as well as the draft. A version is shown on the storefronts of its own channels, and that of a product’s description on those of the product’s channels now. Without a storefront, it can still be restored.
- **In a new tab,** the preview works until its token runs out, because the editor cannot renew it there.
- **Address patterns:** the option `paths` holds a path for pages, posts, post categories, products, collections and categories, such as `/products/:handle`. The defaults follow Medusa’s starter storefront. “Open live page”, the menu editor and the menu API all use them.

### The editor

Pages, posts, product descriptions and custom types share one full-screen editor with three tabs: Content, Settings and History. Product descriptions have no Settings tab.

- **For a product,** Content starts with a box that names it, says that its name, price and photos stay in Medusa, and opens it there in a new tab. Below are the description and the optional blocks. Languages are switched in the summary before a publish, which therefore also opens for a live description without changes: one that is off shows Medusa’s plain description. A product that is not published in Medusa says so, and its description can be published already.
- **Content** of a page starts with the title, which menus and search results also use, and then the blocks. Until a page is published for the first time, its address is here, below the title.
- **Settings** follows the language that is chosen at the top, as Content does. The original has its address, the sales channels and the SEO fields. Another language has a switch that shows the page there or not, its address and its SEO texts, each with the original’s above it, and names what is the same in every language, with a link to it in the original. The list of languages says where a language is off or its address is in use, and an address that cannot be published in a language that is not open is listed above the form, with a link. The original’s address moves here from Content with the first publish, and stays here when the page is unpublished, so it is never in both. Below an address are those that the page had before in that language.
- **Adding a block** always opens the same drawer on the right, also on an empty page.
- **The link of a button** is an address that is typed, or a page, a product, a collection or a product category that is chosen in a drawer. The field then shows its name and its kind, and says when visitors cannot see it, and why. In another language, the link is the original’s until it is changed there.
- **Undo and Redo** sit above the preview. They cover changes made since the page was opened, in Content, Settings and every language, and each one saves the draft again, also after a publish. Ctrl or Cmd with Z undoes, and with Shift and Z, or Ctrl with Y, redoes. Typing in one field without a long pause is one change. An undo opens the place where the change was. What the store no longer allows, such as a block that is switched off, cannot come back: the editor asks before it is taken out, and the list of changes starts again. So does it with someone else’s version, and with one that is restored. History covers older versions. The phone editor leaves the buttons out.
- **History** lists the draft, with who edited it and when, and below it every published version, newest first, with its time, who published it and “Live now” on the one that is live. The preview shows the one that is chosen, in the language and on the storefront that are chosen, under a bar that names it. Undo and Redo are off meanwhile. “Restore as draft” in that bar saves first, and asks only when the draft has changes that are not published. The restored draft is in the editor at once, and visitors see nothing until it is published. Images that were deleted since, and what no longer fits a block, are marked at their fields. When someone else saved in between, nothing is restored. When the answer is lost, nothing can be changed until the editor knows whether the version was restored, and a deleted image is then marked only after the next save or a refused publish.
- **Publishing** saves what is not saved and opens a summary first: what changed since the live version, one line for each block and each setting, also for their texts in a language; the state of each language, with a switch; and the sales channels. A language that is switched there is saved with the publish, as one change to undo, and “Cancel” leaves the draft as it was. A page that is not live says that it goes live, in place of the list. When the live version cannot be loaded, the summary says so, and the page can still be published. Errors are listed in the form, with links to the fields.
- **Saving:** full pages save the draft by themselves. Drawers, such as a menu item or an image, save with their own button. Only the translations of a menu item are saved while they are typed, like all others.
- **When someone else saved first,** the editor names them, lists the changes that were not saved so they can be copied, and loads the newer version.
- **On a phone,** editing and preview are two tabs.

### Lists

Every list works like Medusa’s Products and Orders: “Add filter” on the left, search and the sort button on the right. There are no tabs or select boxes above a list. While a store has no pages, the only create button is the one in the middle, not one above the list.

- **Pages** can be filtered by status, translations, sales channel, created and edited date, and sorted by title, created or edited date.
- **Homepages** carry a house icon with a tooltip that names the sales channel. On phones, where there is no tooltip, it is a text badge.
- **Product descriptions** can be filtered by their status. The products belong to Medusa and the status to the plugin, so this filter spans two modules and needs an early test.

### Navigation in the admin

Medusa’s left menu gets one item, Storefront. Opening it shows the plugin’s own menu inside the page, to the left of the content. Medusa’s menu stays where it is. Decided on 22 December 2026, for stability.

| Group | Items |
| --- | --- |
| Website | Pages, Menus, Redirects, Media, Form messages |
| Blog | Posts, Categories |
| Store | Product descriptions |
| Your content | Content types added by the store’s developer; hidden if there are none |
| Configuration | Site settings |

- **Address:** `/app/storefront` goes to `/app/storefront/pages`, and the open item is highlighted. Every section has its own address.
- **Phones:** the menu becomes a button above the content that opens a sheet with the sections at the bottom of the screen. Where else there is no room for a menu, such as on a small laptop, it becomes a selector above the content.
- **Why not replace Medusa’s menu:** Medusa has no official way for a plugin to do it. A workaround passed its tests, but a Medusa update could break it.
- **Releases:** the Blog and Your content groups appear with the second release.

The menu inside the page was shown working in Medusa 2.25.1 on desktop. The drawings of the screens are the owner’s and not public. The [guide for editors](guides/editors.md) has pictures of the finished ones.

### Admin components

The screens use Medusa’s own components, so the plugin looks like the rest of the admin.

| Need | Built with |
| --- | --- |
| Buttons, inputs, selects, tables, badges, messages | `@medusajs/ui` |
| Search, filter and sort bar above lists | A small component of our own from `@medusajs/ui` parts. Medusa’s own bar is internal and cannot be imported, and the public `DataTable` places its filter button differently. |
| Full-screen editor | `@medusajs/dashboard/components` |
| Action menus | `DropdownMenu` from `@medusajs/ui`. Medusa’s own `ActionMenu` shows why an action is disabled only to a mouse, not on a phone. |
| Icons | `@medusajs/icons` |
| Drag and keyboard reordering | dnd-kit, which Medusa’s admin also uses |
| Rich text editor | Tiptap, styled to match |
| Image upload | A small component and an upload route of our own, which store the file through Medusa’s File Module. Medusa’s own route does not check what a file is, and its client reports no progress. |

The plugin sets its own layout sizes with inline styles or its own stylesheet. In the test store, Medusa’s admin build skipped the plugin’s Tailwind classes that the admin does not already use.

## APIs and storefront

The storefront reads content through the public routes below. Admin routes cover creating, editing, publishing, unpublishing, duplicating and deleting entries of any type, choosing the homepage, settings and menus of each channel, listing definitions, managing the media library, and reading submissions.

| Store route | Returns |
| --- | --- |
| `GET /store/content/home` | The published homepage of the storefront’s channel |
| `GET /store/content/settings` | The channel’s site settings |
| `GET /store/content/menus/:role` | A menu as a tree, with labels and addresses filled in |
| `GET /store/content/products/:product_id` | The rich description and blocks of one product |
| `GET /store/content/collections/:collection_id` | The rich text and blocks of one collection |
| `GET /store/content/categories/:category_id` | The rich text and blocks of one product category |
| `GET /store/content/entries/:type` | A list without blocks, for sitemaps, static builds and the blog; posts can be filtered by category |
| `GET /store/content/entries/:type/:slug` | One published page, post, category or custom entry |
| `GET /store/content/redirects?path=…` | Where a visitor goes on from an address without anything: by a typed redirect, or to the entry that had it before |
| `GET /store/content/redirects/:type/:slug` | Where the entry is now that had this address before |
| `GET /store/content/preview/:id` | A draft or an earlier version, only with a valid preview token and never cached |
| `POST /store/content/forms/:entry_id/:block_id` | Accepts a contact form submission |

**Contact form.** Visitors fill in a name, an email address and a message. A submission is validated, stored and announced as a Medusa event, and appears in the admin. If an email provider is set up in Medusa, the plugin can also notify an address set in its options. A hidden trap field catches simple bots, and each form takes at most 60 messages in an hour, or the number in the option `forms`. Submissions contain personal data, so admins can delete them, and the option `forms.keepDays` deletes old ones by itself. A store can check a message itself before it is stored, such as with a captcha. They are listed under Form messages, where an admin reads one, starts a reply in their own mail program, or deletes it for good. Several can be selected in the list and deleted at once, and so can redirects.

**Storefront package.** A small React package maps each block type to a component you own:

```tsx
<ContentBlocks
  blocks={page.blocks}
  components={{ hero: Hero, faq: Faq, testimonial: Testimonial }}
/>
```

It also includes types, a rich text renderer and example components for Next.js. Storefronts on other frameworks can use the Store API directly.

**Caching.** Publishing and unpublishing emit an event with the entry’s type, and an example subscriber in the test store refreshes the example storefront’s cached pages, all of them after each change. Menus must be refreshed after any of these events and after product changes, because they show other entries’ titles and addresses. A change to an image’s alt text emits an event too.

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
| Contact form | Validation, storage, the event, the trap field and the limit for an hour |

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
- The plugin’s menu is part of its own pages and does not touch Medusa’s left menu.
- “Show in languages” needs its own value for the original language, because `defaultLocale` is optional. In the test version, a block limited to chosen languages never showed in the original.

### Screens and the rules behind them

The rules that came from the screen designs hold too. They were tested on 22 December 2026 in a third new Medusa 2.25.1 store, on a production build with two servers: 124 API checks and 91 browser checks passed. The earlier content type checks and the older items below were repeated on the shared tables.

| Area | What was confirmed |
| --- | --- |
| Media library | Five image formats, refused files, progress, cancelling, drag and drop, translated alt text, where an image is used, and the delete rules, also when one server deletes an image while the other starts using it |
| Lists | Filters, search and sorting that survive a reload and going back; typing the title to delete |
| Speed | With 5,000 pages and 20,000 products, lists answer in about 0.1 seconds or less |
| Editor | Undo and redo across text, rich text, order, blocks and translations; image, product and category pickers; “out of date” and “Still correct” |
| Publishing | The summary, all errors at once with links to the fields, previewing and restoring an earlier version |
| Two people editing | The second is told who saved, can copy their own unsaved text, and overwrites nothing |
| Menu tree | Mouse and keyboard, three levels, items that move with everything under them, and the reasons for hidden items |
| Languages and addresses | `extraLocales`, `defaultLocale`, a homepage in a language that is switched off, edits made in Medusa, and address patterns |
| Preview | Admin and storefront on two different HTTPS sites, tokens renewed without a reload, and recovery after a lost connection |
| Contact form | Validation, messages, and the notification passed to Medusa’s email channel |

**Rules this adds for the build**

- A translated text that is removed must be sent to Medusa as an empty text. Medusa merges translations, so a text that is only left out stays live. Undoing a failed publish must do the same.
- Alt text starts as an empty text, not as nothing, because Medusa never translates a field with no value.
- List queries written in SQL must leave out deleted rows, or PostgreSQL ignores Medusa’s indexes. The list of 5,000 pages took over 5 seconds without this.
- A drawer opened from code must hand the keyboard focus back when it closes. Medusa’s drawer only does so when it has its own trigger button.
- With Medusa’s local file storage, a new production build can remove uploaded images, because they lie inside the build folder. The plugin’s setup guide must recommend separate file storage for live stores.

**Not tested yet:** a store in production on a hosting service, delivery by a real email provider, and file storage other than Medusa’s local one.

## Build order

When this order was made, the preview had not run on real hosting, so a rough version of it comes early.

1. **Foundation:** the repository and development setup, the shared entry tables, the page type, admin and store routes, sales channel rules, publishing, unpublishing and version history.
2. **First full path:** hero and rich text blocks, the Pages list with search and filters, a basic editor with a language switcher, and live preview in a Next.js storefront.
3. **All blocks:** the remaining built-in blocks, custom blocks, drag reordering, undo and redo, the summary before publishing, the media library, and product and image pickers.
4. **Product descriptions:** the section on the product page, the products list, and preview on the storefront’s product page.
5. **Site settings and menus:** the settings form, the menu tree editor, and a choice of set per channel.
6. **Contact form:** submissions, notification and spam trap.
7. **First release:** guides for developers and editors, accessibility checks, and the first npm release.
8. **Second release:** redirects and nested addresses, custom content types, and content on Medusa’s categories and collections, then the blog.
9. **Third release:** Medusa 2.23 and 2.24, scheduled publishing, typed redirects, the version note and a join table for the products of a grid.
10. **Fourth release:** a limit, an end date and a check of a store’s own for form messages, deleting several redirects or messages at once, and a permission for content. What comes after it is in the [roadmap](plan/ROADMAP.md).

## Development setup

The plugin is developed on its own, without any real store. The repository uses Medusa’s standard plugin workflow, plus two small apps to test against.

| Folder | Contents |
| --- | --- |
| `packages/plugin` | The plugin, created with `create-medusa-app --plugin` |
| `packages/storefront` | The React package for storefronts |
| `apps/store` | A standard Medusa store with demo products, and several languages |
| `apps/storefront` | A Next.js storefront for the live preview |

- **Daily work:** `medusa plugin:develop` rebuilds the plugin on each change and passes it to the test store.
- **Database:** PostgreSQL runs in Docker, so a contributor needs only Node.js and Docker.
- **Tests:** unit tests, API tests with Medusa’s test tools, and browser tests of the editor. All of them run with `pnpm gate` before a merge, and GitHub Actions only by hand ([record 0018](adr/0018-a-lighter-process.md)).
- **Releases:** MIT license, public npm package, and a changelog with upgrade notes.

## Risks

- **Preview in a frame** depends on each storefront’s security headers and hosting. It worked between two addresses on one machine, and on 2026-12-30 with the example storefront on Vercel and the store behind a public tunnel. Other hosting services are not tested.
- **Medusa updates** can affect admin extensions, so the test store should run against each new release.
- **Form spam** may get past a trap field. The limit for an hour stops a flood, but not a few messages, for which a captcha may be needed.
- Mostra moves fast: it published 14 npm releases in its first month, and translations and preview are already specified there.

## Open questions

- [x] What is the plugin called? This also sets the npm package name and the table prefix.

  Storefront Studio, with the admin menu item “Storefront”. The npm package is `medusa-plugin-storefront-studio`, and every table starts with `storefront_studio_`.
