# 0015. Menus and links to content

- Status: accepted
- Date: 2026-12-29
- Supersedes: none

## Context

A storefront needs a header and a footer menu, each as a finished tree in the visitor's language. An item leads to a page, a product, a collection or a category, whose address can change and which can be gone or hidden. Links in blocks have the same need: [0004](0004-block-and-field-definitions.md) left them typed until there were address patterns. Entries with a role, a placement made with the entry and a list in a type exist since [0014](0014-site-settings.md). The tables, the stored form of a link and the answer of the Store API are expensive to change once stores use them.

## Decision

**A link can name its target.** A field of kind `link` also accepts `page:<id>`, `product:<id>`, `collection:<id>` and `category:<id>`, in the same text column. A page is named by its entry's id, the others by Medusa's. Rich text accepts only the typed forms, as before. A target that does not exist is a warning on a save and an error on a publish, with the codes `unknown_page`, `unknown_product`, `unknown_collection` and `unknown_category`, as for the products of a grid. A target that exists but is hidden stops nothing.

**The Store API returns where a target is now,** as `{ url }`, for each request: a path that starts at the storefront's own root. The storefront adds what it puts before every address, such as a language. The homepage of the request's channel is at `/`. The language is the one that was asked for, also where the content around the link is shown in the original, because the visitor stays in it. Amended 2026-12-29 (D14.2). The answer is `null`, or the original's link for a translated one, when nobody can be sent there:

| Target | Can be reached when |
| --- | --- |
| Page | it is live, in one of the request's channels and on in the language; the channel's homepage in every language |
| Product | it is published and in one of the request's channels |
| Collection | it exists |
| Category | it exists, is active and not internal, and so is every category above it |

**Address patterns** are the option `paths`, with `page: "/:slug"`, `product: "/products/:handle"`, `collection: "/collections/:handle"` and `category: "/categories/:handle"` unless a store says otherwise. A storefront's `product_path` is the pattern for products on that storefront in "Open live page"; without one it is `paths.product`.

**A menu is an entry of the type `menu`.** Its title is a name for editors: required to publish, not translatable, never returned to a storefront. It has no address, channels or blocks of its own. Its one field is the list `items`, in `storefront_studio_menu_item`: `label` and `link`, both translatable, and `depth`. An empty link is a heading. An empty label stands for the target's own name in the language; an item without a target needs a label to publish.

**The tree is a list with depths.** The items are stored in the order in which they are read from top to bottom, each with a `depth` of 0, 1 or 2. An item is below the nearest one before it with a smaller depth. The first has the depth 0, and none is more than one deeper than the one before it; a save refuses anything else with `invalid_depth`. So a tree cannot have a loop, a missing parent or a fourth level.

**A placement with the role `menu:<place>` says where a menu is used,** by the rules of 0014: it is made with the entry, there is one menu for each place and channel with drafts included, a `null` channel is the default, a channel's own takes over with its first publish, and it goes with its channel. A menu cannot be unpublished, duplicated or previewed. Unlike settings, the default of a place can be deleted too.

**The places** are the option `menus`, a list of `{ role, name }`, with `header` and `footer` unless a store says otherwise. A menu can only be created for one of them. One whose place is gone from the option stays, is served, and can be deleted.

**Creating** is `POST /admin/content/entries` with `{ type: "menu", title, role, sales_channel_id, copy_from }` and nothing else. `copy_from` is the id of any menu, whose draft is copied with its translations. What is there already is returned as it is.

**The Store API** has `GET /store/content/menus/:role`:

```json
{ "menu": { "id": "…", "role": "header", "locale": null, "published_at": "…",
  "items": [ { "id": "…", "label": "Shop", "link": null, "children": [
    { "id": "…", "label": "Shirts", "link": { "url": "/collections/shirts" }, "children": [] } ] } ] } }
```

Channels, languages and the `404` are as for settings. An item whose link leads nowhere now is left out with everything below it; a heading stays, also without items. The name that stands in for an empty label is in the language of the menu, which is the original where the menu is off in the language. Where a language has a typed link instead, the name is that of the original's target; without one that can be reached, the item has no name there and is left out like a hidden one. Amended 2026-12-29 (D14.3).

**The admin API** has `GET /admin/content/links?link=…`, which says of each named target its name, address and languages, whether it can be reached, and in which channels, for the pickers and the reasons in the tree. It returns nothing of Medusa's records to a role that may not read products, not even whether one exists. An answer is `{ links }`, each with `link`, `kind`, `status`, `name`, `url`, `sales_channel_ids` and `locales`, for at most 100 links. A page that is not live is described as its draft is. Amended 2026-12-29 (D14.5). The list of entries can be narrowed by `role`, and the draft of a listed entry has `item_count`, for the list of menus. Amended 2026-12-29 (D14.6).

**The page of a menu** has its items as rows, which are moved with the mouse, a finger or the keys and take along what is below them. A line shows where an item would go. How far it is moved sideways chooses its depth there, but only one at which nothing that follows gets another parent. The same steps are in the menu of its row and on Alt with an arrow key, and each is one change to undo. An item is edited in a drawer that changes the draft with its own "Save". A row says why visitors do not get its item, also when that is because of the one above it, or only in some of the channels that use the menu. Amended 2026-12-29 (D14.7). In a language, the rows have the names, addresses and reasons of that language, and cannot be moved. An item opens in the same drawer with its translations, which are saved while they are typed: each is a text beside its original, and can have two versions to choose from. Amended 2026-12-29 (D14.8).

## Consequences

- A change of a page's address, and a product that is hidden, reach menus and buttons without a publish. A storefront that caches has to refresh menus and pages with links after any event of an entry and after changes of products, collections and categories.
- An answer with links costs a query for each kind of target.
- Two menus for one place and channel cannot be prepared side by side: the draft of the one there is serves for that.
- Medusa's translation screen shows a named target as `page:sfentry_…`.
- Moving an item with everything below it is a change of its place in the list and of the depths, which the editor makes together.
- A new kind of target, such as a post, needs a new word before the colon, but no migration.

## Alternatives

- Two columns for the kind and the id of a target: declined; links in blocks would each need a second column and a migration of every store's blocks.
- Storing the address that a target had when it was chosen: declined by the owner; it breaks when the address changes and is wrong in other languages.
- A `parent_id` for each item: declined by the owner; new items have no id yet when they are saved, and loops and missing parents need checks of their own.
- A second menu for the same place that replaces the first when it is published, as drawn: declined by the owner; what becomes of the first one has no good answer.
- `{ entry }` with the items under `fields`: declined by the owner; every storefront would have to build the tree and leave out hidden targets itself.
- Refusing to publish a menu with a hidden target: declined; a product that is a draft today can be published tomorrow.

## Rules

- **Links to content.** Store the target of a link as `page:`, `product:`, `collection:` or `category:` and its id, and look for its address on each request with the option `paths`. Return `null` for one that the visitor cannot reach, and never its id. (with: 0004)
- **Menu trees.** Keep a tree as an ordered list with depths, and change the place and the depth of an item together with all that is below it. Leave an item that cannot be reached out of an answer with everything below it. (with: 0004)
- **Menu places.** Give a menu the role `menu:<place>` with a placement made with its entry, by the rules for settings; only its default can be deleted too. (with: 0014)
