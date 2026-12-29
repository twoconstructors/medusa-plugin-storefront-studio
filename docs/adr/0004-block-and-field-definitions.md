# 0004. Block and field definitions

- Status: accepted
- Date: 2026-12-22
- Supersedes: none

## Context

A block or a content type is a Medusa model plus a description of its form. The same description must drive the server's checks, the Store API and, later, the editor, for the plugin's own blocks and for those a store adds. Links and rich text are stored in every page and every version, so their format is expensive to change.

## Decision

**One definition per block and per content type.** It names the type, a label, an optional description, the model and its fields, each made with a helper: `field.text({ required: true })`. A field without a label gets one from its name. The checks for a draft and for publishing, and the Store API's form of a value, come from the definition; no block has checks of its own. Whether a field is translatable is read from the model and not repeated. A store defines blocks of its own with the public `defineBlock` ([0012](0012-custom-blocks.md)); content types are still internal. Amended 2026-12-26 (D10.2). The admin API describes the definitions, without their models and functions ([0005](0005-the-content-api.md)). Amended 2026-12-24 (D5.1).

**The content type `product`** is the description of a product. Its one field, `description`, is a rich text that is required to publish. The definition of a type whose entries describe a record of Medusa names the kind of record, as `record`. Such a type has no title, address or channels of its own (`isAddressed: false`, below): its checks need none of them, and refuse all three. `record` only makes the code of that `belongs_to_product` ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.1). Amended 2026-12-29 (D13.1).

**The content type `settings`** is what every page of a storefront shares, with the fields in [0014](0014-site-settings.md). A definition of a type also says whether its entries have a title, an address and channels of their own (`isAddressed`), whether they have blocks (`hasBlocks`), and, as `role`, which placement is made with each entry. What a type does not have is refused with the code `not_in_type`, or `belongs_to_product` when the type names a `record`. An entry of a type with a `role` also starts with an empty draft, and cannot be unpublished, duplicated or previewed, nor deleted while it is the default; the placement routes refuse the role ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.1).

**The content type `menu`** is a tree of links ([0015](0015-menus-and-links-to-content.md)). Three more parts of a definition are for it: `isNamed`, for a title that is only a name for editors; `hasPlaces`, for a role with a place in it; and `canLoseDefault`. A list with a `depthField`, which the helper `field.list` does not take, is a tree: the number that it names says how deep an item is, and a save refuses a depth that leads nowhere with `invalid_depth`. Amended 2026-12-29 (D14.1). A text with `nameOf`, which no helper takes either, is not required while the link that `nameOf` names has a target, whose name stands in for it. Amended 2026-12-29 (D14.2).

**A block in a draft** is `{ id, type, locales, fields, translations }`; `locales` is `null` for "all languages". [0007](0007-languages-and-translations.md) describes both. Amended 2026-12-23 (D3.1).

**The first blocks:**

| Block | Field | Kind | Required to publish |
| --- | --- | --- | --- |
| `hero` | `heading` | text | yes |
| | `text` | textarea | |
| | `image` | image | |
| | `button_label`, `button_link` | text, link | both or neither |
| `rich_text` | `content` | rich text | yes |
| `product_grid` | `heading` | text | |
| | `source` | select: `products`, `collection` | yes, `products` in a new block |
| | `products` | products | when `source` is `products` |
| | `collection` | collection | when `source` is `collection` |
| | `limit` | number: 1 to 100 | yes, 8 in a new block |
| `image_with_text` | `image`, `heading`, `text` | image, text, textarea | yes |
| | `image_side` | select: `left`, `right` | yes, `left` in a new block |
| | `button_label`, `button_link` | text, link | both or neither |
| `faq` | `heading` | text | |
| | `questions` | list of `question`, `answer`: text, textarea | at least one, with both texts |
| `call_to_action` | `heading` | text | yes |
| | `text` | textarea | |
| | `button_label`, `button_link` | text, link | yes |

`image_with_text` and `call_to_action` are from D9. Amended 2026-12-26 (D9.1). So is `faq`. Amended 2026-12-26 (D9.2). And so is `product_grid`. Amended 2026-12-26 (D9.5).

**A list is a field of kind `list`,** of a block or a content type. Amended 2026-12-29 (D13.1). Its definition has the fields of an item and a model of their own ([0002](0002-entries-drafts-and-versions.md)), and an item's fields can be of every other kind but not a list. An item is a small block: `{ id, fields, translations }` in a draft, and `{ id, fields }` in the Store API. A list has at most 100 items; a save refuses more with the code `too_many_items`. A required list needs an item to publish. Everything that walks through content also goes through the items, with the helpers in `definitions/items.ts`. Amended 2026-12-26 (D9.2). The definition also says what to call one item, such as "Question", from which the editor makes "Add question". The editor builds the form of an item as that of a block. It has helpers of its own, in `src/admin/lib`, only where it needs an item by its key, an item's position, or a second block to compare with, which the shared ones do not give. Amended 2026-12-26 (D9.3).

**A choice is a field of kind `select`.** The definition names its options, each with a value and a label, and the column holds the value as text, without a check in the database. The first option is the value of a new block and of a field that is left out, so a choice is never empty. A save refuses a value that is not an option, with the code `invalid_option`. The column is not translatable. Amended 2026-12-26 (D9.1). An option can have a description, which the editor shows below its label where a choice decides which other fields count. A number can have one too, which the editor shows below its field. Amended 2026-12-26 (D9.6).

**A number is a field of kind `number`,** a whole one. The definition has the smallest and the largest that it can be, and the `default`, which is the value of a new block, of a field that is left out and of a broken live value. So a number is never empty. A save refuses anything else, also a number written as text, with the code `invalid_number`. The column is not translatable, and the database checks only that it is a whole number. Amended 2026-12-26 (D9.5).

**Products and a collection of Medusa are stored by their ids:** a field of kind `products` as a list of texts in the order that the editor chose, and one of kind `collection` as a text, `""` for none. Neither column is translatable. A field has at most 100 products, each once; a save refuses more with `too_many_items`, one that is there twice with `duplicate_id`, and an id of a product or a collection that is longer than 100 characters with `invalid_id`. As with an image, a save keeps an id that Medusa does not have and warns, with `unknown_product` or `unknown_collection`, and a publish refuses it. An answer lists at most the first 1000 of them, because a draft has room for thousands; a publish is refused as long as there is one. A product that is a draft, or in another sales channel, exists. Nothing stops Medusa from deleting one afterwards, so the Store API returns the ids, as `[{ id }]` and as `{ id }` or `null`, without a promise that there is such a product; a storefront loads them itself, for its prices and its stock ([0010](0010-storefront-package.md)). Amended 2026-12-26 (D9.5).

**A field of kind `products` or `collection` can count only while another one has a certain value,** which its definition names as `onlyWhen`. Without that value it is not required, not looked up in Medusa and returned in its empty form, but the draft and the live row keep what is in it, so that a change of mind loses nothing. Its form is checked in any case. The other field is a choice or a switch beside it, and goes by its own empty value when it is broken. Only these two kinds can have a condition. For a text it would also have to change what is counted as untranslated, and for an image where it is in use. Amended 2026-12-26 (D9.5). The editor shows only the fields that count, and shows the field that decides it as cards below each other when it is a choice. Amended 2026-12-26 (D9.6). One that does not count is shown all the same while its value does not fit, because that stops a publish too. Amended 2026-12-26 (D10.5).

**Where this record says that a save refuses a value,** one that the stored draft already has, unchanged and in the same place, is kept with a warning instead, because its definition can have changed since ([0012](0012-custom-blocks.md)). Amended 2026-12-26 (D10.4).

**Links are stored as readable text:** an `https://` or `http://` address, a path that starts with one `/`, `mailto:` or `tel:`. Anything else is refused. The Store API returns an object, `{ "url": "…" }`, or `null`. In a field, but not in a rich text, a link can also name a page, a product, a collection or a category as `page:<id>` and so on, whose address is looked up on each request ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.2).

**Rich text is Tiptap's JSON document,** in a text column. The server accepts only the parts it knows: paragraphs, headings of level 2 and 3, bulleted and numbered lists, line breaks, bold, italic and links. Attributes it does not know are removed, unknown nodes and marks are refused, and link addresses follow the rule above. A document without visible text counts as empty. The server checks the JSON itself, without Tiptap. The Store API returns the JSON document as an object, or `null` when it is empty. Amended 2026-12-22 (D1.1).

**A live value that does not pass its field's check** is returned by the Store API in its empty form: `null` for a link or rich text, `""` for a text. This can happen because Medusa's translation screen writes to live content without the plugin's checks. From D3, a translation that does not pass gives the original text instead, and the empty form only when the original does not pass either. Amended 2026-12-22 (D1.1). The id of an image that does not exist is such a value too, with `null` as its empty form. Amended 2026-12-25 (D8.4). The empty form of a choice is its first option. Amended 2026-12-26 (D9.1). That of a number is its default. Amended 2026-12-26 (D9.5).

**Images are stored as the id of an image** in the media library ([0011](0011-media-library.md)). The definition says whether one is required, as for any other field. Amended 2026-12-26 (D9.1). A save accepts any text as the id and warns when no such image exists, and a publish refuses it, with the exceptions in 0011. Amended 2026-12-25 (D8.3). The Store API returns the image itself, `{ url, alt, width, height }`, or `null`, so a storefront never sees a bare id. Amended 2026-12-25 (D8.4).

**Zod** comes from `@medusajs/framework/zod`.

## Consequences

- A new block needs a model, a migration and a definition, and gets its checks and its API form from them. One of the plugin's own also needs a picture for the editor, in `src/admin/lib/block-pictures.ts`; without one it would be listed under "Your blocks". Amended 2026-12-24 (D5.7). A block of a store is in its Medusa config and needs no picture. Amended 2026-12-26 (D10.2).
- Rich text loads into the editor without a conversion, and storefronts need a renderer for a small, fixed set of nodes.
- Medusa's translation screen shows rich text as raw JSON, but links as plain text.
- Allowing more formatting later is a change to the accepted set and to the storefront renderer, not to stored content.
- If Tiptap changes its document format, the plugin converts at its own edge.

## Alternatives

- Rich text as HTML: declined, because it brings raw markup into the storefront.
- A neutral rich text format of our own: declined by the owner; it needs a conversion on every load and save.
- Links to a chosen page now: declined by the owner; they need the address patterns of D14, which has them.
- Links stored as JSON objects: declined, because they would be unreadable in Medusa's translation screen.
- Rich text in the Hero: declined by the owner; it stays plain.

## Rules

- **Definitions.** A block's or type's checks and its Store API form come from its definition. Do not write checks for one block by hand, and read what is translatable from the model.
- **Choices.** Store a `select` as text in a column that is not translatable and has no check in the database. Its first option is its empty value; refuse any value that is not one of its options with `invalid_option`.
- **Lists.** Give the items of a list a model of their own and fields as a block has, but never a list. Whatever walks through the content of an entry or its blocks also walks through their items, with the helpers in `definitions/items.ts`; the editor has its own only where it needs an item's key, its position or a second block.
- **Numbers.** Give a `number` a smallest, a largest and a default, which is its empty value, and refuse anything but a whole number between them with `invalid_number`.
- **Products.** Store products and collections of Medusa by their ids, return them as `{ id }`, and never load them for a storefront. Look for them in Medusa on a save and on a publish, with one query for each kind, list at most 1000 that are gone in one answer, and never let one break an answer of the Store API.
- **Only when.** Give `onlyWhen` only to a `products` or `collection` field. Ask `isInUse` before a field is required, looked up or returned, and keep the value of one that does not count.
- **Links.** Store a link as text: `http(s)://`, a path with one leading `/`, `mailto:` or `tel:`, or in a field the target that it leads to; refuse the rest, and a target in rich text. Return it as `{ url }` or `null`.
- **Rich text.** Store Tiptap JSON as text and accept only the allowed nodes, marks and attributes, checked on the server. Return it as a JSON document, or `null` when empty. Never store or return HTML.
- **Broken live values.** Check a live value again before the Store API returns it, and return one that does not pass in its empty form; from D3, a broken translation gives the original.
- **Images.** Store the image's id, and never return a bare id from the Store API: return `{ url, alt, width, height }` or `null`. (with: 0011)
- **Zod.** Import it from `@medusajs/framework/zod`.
