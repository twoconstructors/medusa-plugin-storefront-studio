# 0013. Product descriptions

- Status: accepted
- Date: 2026-12-28
- Supersedes: none

## Context

A store needs more than Medusa's plain description on a product page. The spec decided that editors write a rich one on the product itself, with drafts, history, languages and preview as a page has ([0002](0002-entries-drafts-and-versions.md)). But a page has a title, an address and sales channels of its own, and a product's belong to Medusa. Products live in another module, which can change or delete them at any time without asking the plugin. What the Store API returns, and what holds the two together, is expensive to change once storefronts use it.

## Decision

**A description is an entry of the type `product`,** with the product's id in `record_id`. Its own field is `description`, a translatable rich text that is required to publish, in the table `storefront_studio_product_description`. Blocks are optional.

**A product has at most one.** A unique index on `type` and `record_id` holds that, and creating takes an advisory lock on both. `POST /admin/content/entries` with `{ type: "product", product_id }` creates it, or returns the one that is there, so repeating it is safe. An unknown product is refused with a `404`, and any other key beside the two with `unknown_field`. Amended 2026-12-28 (D12.1). The entry cannot be duplicated, and its `product_id` never changes.

**The first draft is made by the server** from Medusa's plain description: a paragraph for each part between empty lines, with the line breaks in it. Amended 2026-12-28 (D12.1). For each language that the store has, Medusa's translation of it becomes the draft's translation. A language whose code a draft cannot have is left out. Because the answer has these texts, also those of a product that is not published, the create asks for the permission to read products, as Medusa's own routes do. Amended 2026-12-28 (D12.1). After that the two are not kept in sync, and Medusa's text is never written.

**What belongs to the product stays there.** The entry's `title` and `slug` are `""` in the draft, in every language, and its live `slug` is `null`. `sales_channel_ids` is always `null`. A save with anything else is refused, with the code `belongs_to_product`. A title that someone gives the entry in Medusa's translation screen is ignored, also by the Store API: no draft could settle it. Amended 2026-12-28 (D12.1). Whether an entry is live is therefore read from `published_at`, for every type. Where an admin screen needs a name, it is the product's title now.

**The Store API** has `GET /store/content/products/:product_id`, which returns `{ entry }` in the shape of [0005](0005-the-content-api.md) with a key `product_id`, and `title` and `slug` as `""`. Entries of other types have `product_id: null`. The routes under `/store/content/entries` answer `404` for the type `product`. `alternates` says in which languages the description is live, with `""` for each address. Amended 2026-12-28 (D12.3).

**Visibility follows the product,** which is asked for on each request. The description of a product that is gone, is not published or is in none of the request's channels gets the usual `404`, and so does one that is off in the language of the answer. A storefront then shows Medusa's plain text.

**The preview** ([0009](0009-live-preview.md)) also shows the description of a product that is not published, because it is written before the product is. It needs the token, and a key with one of the product's channels. The storefront cannot get such a product from Medusa, so it shows the description and the blocks alone.

**Events** of the entry have `product_id` as well, and `slug` is `null`. In those of other types, `product_id` is `null`. Amended 2026-12-28 (D12.1).

**When a product is deleted,** a subscriber to Medusa's `product.deleted` deletes its description for good, with its history, translations and uses of images, and sends the entry's own event. Until it has run, or if the event is lost, nobody sees the description, because its product is gone. It looks for the product first, and again under the entry's lock, for which it can have waited, and does nothing when the product is there, for example because it was restored since. Medusa sends an event for each product, so one that fails does not stop the others; the log names it, and `storefrontStudioDeleteProductDescriptionWorkflow` can be run again for it. A create at the same moment could store its entry after the subscriber has looked for one, so it looks for the product again once the entry is stored, and is undone with the same `404` when that is gone. Amended 2026-12-28 (D12.2).

**The list** is `GET /admin/content/products`: Medusa's products, each with its entry's summary or `null`. It asks for the permission to read products, as Medusa's own route does, and tells a product's channels only to a role that may read sales channels. The filter by status, which has `none` for a product without a description, reads the ids from the plugin's tables and gives them to the Product Module. The plugin never joins Medusa's tables in SQL. It is sorted by the product's title or creation, and not by when a description was edited, which only the plugin knows. [0005](0005-the-content-api.md) has its parameters and its answer. Amended 2026-12-28 (D12.5).

**The editor** is that of a page ([0008](0008-admin-screens.md)), without a title, an address, channels and Settings. It reads the product with the list's route, again whenever its window gets the focus, and works without it: when the product cannot be loaded, or the role may not read products, the description can still be saved and published. The preview is offered on the storefronts that show one of the product's channels, and there is none while these are not known. Amended 2026-12-28 (D12.7).

**The section on Medusa's page of the product** shows what is stored now, and reads it with the list's route each time that the page or its window is opened again. When it cannot be loaded, or the role may not read products, only the section says so. "Write description" is the same create as in the list, so two tabs that begin at once open the same draft. Amended 2026-12-28 (D12.8).

**The address on the storefront** comes from `product_path`, a key of each storefront in the plugin's option, with `/products/:handle` as the default. `:handle` has to be in it, and no other placeholder can be, or the server does not start. The admin links to every published product that a storefront shows, with or without a rich description, because its page is there either way. A role that may not read sales channels gets no link, and the reason in its place: which storefront shows the product cannot be told without them. Amended 2026-12-28 (D12.6).

## Consequences

- Drafts, publishing, history, translations, images and the editor work for products without a second set of code.
- A cached answer never has an outdated name or address of the product. The storefront has loaded both already.
- A change of the product's status or channels shows or hides its description at once, but sends no event of the plugin. A storefront that caches has to follow Medusa's product events too.
- A store that restores a deleted product in Medusa has lost its description, unless the event had not been handled yet. Amended 2026-12-28 (D12.2).
- Each request for a description asks the Product Module too.
- Code that took a `null` slug for "not live" is wrong now.
- When a workflow creates a description and fails later, undoing it deletes the entry, unless it was saved or published since, also by that workflow: someone else can have got the same one from a create of their own, and the next create returns it. Someone who only opened it gets a `404` for the next request, and creating it again works. Amended 2026-12-28 (D12.1).
- D14 adds addresses of other types beside `product_path`.

## Alternatives

- The product's title and handle as `title` and `slug`: declined by the owner, because a cached answer goes stale when the product changes.
- A fixed `/products/:handle` until D14: declined by the owner; stores with other addresses would get wrong links.
- No preview before the product is published: declined by the owner; the description is written first.
- Only the original in the first draft: declined by the owner; publishing would replace Medusa's translated text with the original.
- Medusa's hook `productsDeleted`: declined, because a workflow's hook takes one handler, which belongs to the store.
- A join with Medusa's product table: declined, because a module does not rely on another one's tables.
- Separate product pages, or formatted text in Medusa's own field: declined in the spec.

## Rules

- **One description.** Create a product's entry only through the create that takes `product_id`, under the lock on type and product. It returns the one that is there, and looks for the product again after the entry is stored.
- **Deleted products.** Delete the description of a deleted product only after looking, under the entry's lock, whether the product is really gone, because nothing brings a description back.
- **What is the product's.** Never store a product's title, handle or channels in its entry: they are `""` and `null` there. Ask Medusa for them when they are needed. Tell whether an entry is live by `published_at`, not by its `slug`. (with: 0002)
- **Product visibility.** Ask the Product Module on each store request whether the product is published and in one of the request's channels, and answer `404` otherwise. Only the preview with its token shows one that is not published, and only in the product's channels. (with: 0005, 0009)
- **Products in lists.** Read products and their channels through Medusa's modules or its query, never by SQL on its tables, and ask for the permission to read products where an admin route lists them or returns Medusa's texts of one, and for the one to read sales channels where it returns their channels.
