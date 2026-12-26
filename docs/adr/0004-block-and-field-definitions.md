# 0004. Block and field definitions

- Status: accepted
- Date: 2026-12-22
- Supersedes: none

## Context

A block or a content type is a Medusa model plus a description of its form. The same description must drive the server's checks, the Store API and, later, the editor, for the plugin's own blocks and for those a store adds. Links and rich text are stored in every page and every version, so their format is expensive to change.

## Decision

**One definition per block and per content type.** It names the type, a label, an optional description, the model and its fields, each made with a helper: `field.text({ required: true })`. A field without a label gets one from its name. The checks for a draft and for publishing, and the Store API's form of a value, come from the definition; no block has checks of its own. Whether a field is translatable is read from the model and not repeated. In this version the definitions are internal. The public `defineBlock` and `defineContentType` are settled with custom blocks (D10). The admin API describes the definitions, without their models and functions ([0005](0005-the-content-api.md)). Amended 2026-12-24 (D5.1).

**A block in a draft** is `{ id, type, locales, fields, translations }`; `locales` is `null` for "all languages". [0007](0007-languages-and-translations.md) describes both. Amended 2026-12-23 (D3.1).

**The first blocks:**

| Block | Field | Kind | Required to publish |
| --- | --- | --- | --- |
| `hero` | `heading` | text | yes |
| | `text` | textarea | |
| | `image` | image | |
| | `button_label`, `button_link` | text, link | both or neither |
| `rich_text` | `content` | rich text | yes |
| `image_with_text` | `image`, `heading`, `text` | image, text, textarea | yes |
| | `image_side` | select: `left`, `right` | yes, `left` in a new block |
| | `button_label`, `button_link` | text, link | both or neither |
| `faq` | `heading` | text | |
| | `questions` | list of `question`, `answer`: text, textarea | at least one, with both texts |
| `call_to_action` | `heading` | text | yes |
| | `text` | textarea | |
| | `button_label`, `button_link` | text, link | yes |

`image_with_text` and `call_to_action` are from D9. Amended 2026-12-26 (D9.1). So is `faq`. Amended 2026-12-26 (D9.2).

**A list is a field of kind `list`,** of a block only. Its definition has the fields of an item and a model of their own ([0002](0002-entries-drafts-and-versions.md)), and an item's fields can be of every other kind but not a list. An item is a small block: `{ id, fields, translations }` in a draft, and `{ id, fields }` in the Store API. A list has at most 100 items; a save refuses more with the code `too_many_items`. A required list needs an item to publish. Everything that walks through content also goes through the items, with the helpers in `definitions/items.ts`. Amended 2026-12-26 (D9.2). The definition also says what to call one item, such as "Question", from which the editor makes "Add question". The editor builds the form of an item as that of a block. It has helpers of its own, in `src/admin/lib`, only where it needs an item by its key, an item's position, or a second block to compare with, which the shared ones do not give. Amended 2026-12-26 (D9.3).

**A choice is a field of kind `select`.** The definition names its options, each with a value and a label, and the column holds the value as text, without a check in the database. The first option is the value of a new block and of a field that is left out, so a choice is never empty. A save refuses a value that is not an option, with the code `invalid_option`. The column is not translatable. Amended 2026-12-26 (D9.1).

**Links are stored as readable text:** an `https://` or `http://` address, a path that starts with one `/`, `mailto:` or `tel:`. Anything else is refused. The Store API returns an object, `{ "url": "…" }`, or `null`. A link to a chosen entry or product can later get a scheme of its own in the same column and more keys in the same object.

**Rich text is Tiptap's JSON document,** in a text column. The server accepts only the parts it knows: paragraphs, headings of level 2 and 3, bulleted and numbered lists, line breaks, bold, italic and links. Attributes it does not know are removed, unknown nodes and marks are refused, and link addresses follow the rule above. A document without visible text counts as empty. The server checks the JSON itself, without Tiptap. The Store API returns the JSON document as an object, or `null` when it is empty. Amended 2026-12-22 (D1.1).

**A live value that does not pass its field's check** is returned by the Store API in its empty form: `null` for a link or rich text, `""` for a text. This can happen because Medusa's translation screen writes to live content without the plugin's checks. From D3, a translation that does not pass gives the original text instead, and the empty form only when the original does not pass either. Amended 2026-12-22 (D1.1). The id of an image that does not exist is such a value too, with `null` as its empty form. Amended 2026-12-25 (D8.4). The empty form of a choice is its first option. Amended 2026-12-26 (D9.1).

**Images are stored as the id of an image** in the media library ([0011](0011-media-library.md)). The definition says whether one is required, as for any other field. Amended 2026-12-26 (D9.1). A save accepts any text as the id and warns when no such image exists, and a publish refuses it, with the exceptions in 0011. Amended 2026-12-25 (D8.3). The Store API returns the image itself, `{ url, alt, width, height }`, or `null`, so a storefront never sees a bare id. Amended 2026-12-25 (D8.4).

**Zod** comes from `@medusajs/framework/zod`.

## Consequences

- A new block needs a model, a migration and a definition, and gets its checks and its API form from them. One of the plugin's own also needs a picture for the editor, in `src/admin/lib/block-pictures.ts`; without one it would be listed under "Your blocks". Amended 2026-12-24 (D5.7).
- Rich text loads into the editor without a conversion, and storefronts need a renderer for a small, fixed set of nodes.
- Medusa's translation screen shows rich text as raw JSON, but links as plain text.
- Allowing more formatting later is a change to the accepted set and to the storefront renderer, not to stored content.
- If Tiptap changes its document format, the plugin converts at its own edge.

## Alternatives

- Rich text as HTML: declined, because it brings raw markup into the storefront.
- A neutral rich text format of our own: declined by the owner; it needs a conversion on every load and save.
- Links to a chosen page now: declined by the owner; they need the address patterns of D14.
- Links stored as JSON objects: declined, because they would be unreadable in Medusa's translation screen.
- Rich text in the Hero: declined by the owner; it stays plain.

## Rules

- **Definitions.** A block's or type's checks and its Store API form come from its definition. Do not write checks for one block by hand, and read what is translatable from the model.
- **Choices.** Store a `select` as text in a column that is not translatable and has no check in the database. Its first option is its empty value; refuse any value that is not one of its options with `invalid_option`.
- **Lists.** Give the items of a list a model of their own and fields as a block has, but never a list. Whatever walks through the content of blocks also walks through their items, with the helpers in `definitions/items.ts`; the editor has its own only where it needs an item's key, its position or a second block.
- **Links.** Store a link as text: `http(s)://`, a path with one leading `/`, `mailto:` or `tel:`; refuse the rest, also in rich text. Return it as `{ url }` or `null`.
- **Rich text.** Store Tiptap JSON as text and accept only the allowed nodes, marks and attributes, checked on the server. Return it as a JSON document, or `null` when empty. Never store or return HTML.
- **Broken live values.** Check a live value again before the Store API returns it, and return one that does not pass in its empty form; from D3, a broken translation gives the original.
- **Images.** Store the image's id, and never return a bare id from the Store API: return `{ url, alt, width, height }` or `null`. (with: 0011)
- **Zod.** Import it from `@medusajs/framework/zod`.
