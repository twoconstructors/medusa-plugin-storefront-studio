# 0005. The content API

- Status: accepted
- Date: 2026-12-22
- Supersedes: none

## Context

Storefronts, the admin screens and other code in a store will rely on the plugin's routes and events. Their shapes have to hold for every content type, including those a store defines, whose field names the plugin cannot know.

## Decision

**Store routes** live under `/store/content` and use Medusa's publishable key as other store routes do. They answer for the key's sales channels, or for the one that the parameter `sales_channel_id` names ([0006](0006-sales-channels-and-placements.md)), and refuse a parameter they do not know. Amended 2026-12-23 (D2.2). They answer in the language of the parameter `locale` or the header `x-medusa-locale` ([0007](0007-languages-and-translations.md)). Amended 2026-12-23 (D3.4).

`GET /store/content/entries/:type/:slug` returns one live entry:

```json
{
  "entry": {
    "id": "…", "type": "page", "product_id": null, "locale": null, "title": "About us", "slug": "about-us",
    "alternates": [{ "locale": "en-US", "slug": "about-us" }, { "locale": "de-DE", "slug": "ueber-uns" }],
    "published_at": "2026-12-22T10:00:00.000Z", "is_homepage": false,
    "fields": { "seo_title": "", "hide_from_search": false },
    "blocks": [
      { "id": "…", "type": "hero", "fields": { "heading": "Hello", "button_link": { "url": "/contact" } } }
    ]
  }
}
```

`GET /store/content/entries/:type` returns `{ entries, count, offset, limit }`, with the same entries but without `blocks`, for sitemaps and static builds. An unknown type, an unknown slug, an entry that is not live, one that is in none of the request's channels, one that is off in the language of the answer and an address of another language all give the same 404. Amended 2026-12-23 (D2.2). Amended 2026-12-23 (D3.4).

`GET /store/content/home` returns the homepage as one entry, and `is_homepage` on every entry says whether it is that one ([0006](0006-sales-channels-and-placements.md)). Amended 2026-12-23 (D2.4).

`GET /store/content/preview/:id` returns a draft or an earlier version in the form of one live entry, only with a preview token ([0009](0009-live-preview.md)). It is the only store route that shows an entry that is not live, or one in a language that is off for it. `slug` can be `""` and `published_at` can be `null` there. Amended 2026-12-25 (D6.1).

The list has the last published first, and the same limits as the admin's: 20 unless given and at most 100. It includes entries that are hidden from search engines, and `fields` says so. An entry's answer leaves out a block whose `locales` is a list without the language of the answer, which is `"original"` for the original. Amended 2026-12-22 (D1.5). Amended 2026-12-23 (D3.1). Amended 2026-12-23 (D3.4).

The live tables are read in one repeatable-read transaction, so a publish in the middle of a request never gives a visitor an old title with new blocks. Translations come from Medusa after it, so around a publish they can be of the other version ([0007](0007-languages-and-translations.md)). Amended 2026-12-22 (D1.5). Amended 2026-12-23 (D3.4). The images that an answer shows are read last ([0011](0011-media-library.md)). Amended 2026-12-25 (D8.4). So are the targets of links, which are where they are at that moment ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.2).

A type's own fields are always under `fields`, on the entry and on each block, so they cannot clash with the plugin's keys. A list in a block or in a type is an array of `{ id, fields }`, one for each item in order. Amended 2026-12-26 (D9.2). Amended 2026-12-29 (D13.3). Products are an array of `{ id }` in order and a collection is `{ id }` or `null`, to which more keys can be added; the plugin does not return a product's title or price. Amended 2026-12-26 (D9.5). `slug` is the page's whole address and may one day contain a slash; the documentation tells storefronts not to assume one part.

`GET /store/content/products/:product_id` returns the description of a product as one entry, with its `product_id`, which is `null` for every other type. Its `title`, and its `slug` in every language, also in `alternates`, are `""`. Whether there is an answer depends on the product too ([0013](0013-product-descriptions.md)). Products and their descriptions are an exception to one set of routes for all types (amended 2026-12-29 (D13.3)): here a description is found by its product's id, and under `/admin/content` the products are listed with theirs. Amended 2026-12-28 (D12.3). Amended 2026-12-28 (D12.5).

`GET /store/content/settings` returns the site settings of the request's channel as one entry, with `title` and every `slug` as `""` and `blocks` as `[]`. Like the homepage, they have a store route of their own because they are found by their placement, and are in the original in a language that is off for them. [0014](0014-site-settings.md) says which set it is. Amended 2026-12-29 (D13.3).

`GET /store/content/menus/:role` returns `{ menu }`, a finished tree and no entry: what an item leads to and which items are shown is decided here, not by each storefront ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.3).

`POST /store/content/forms/:entry_id/:block_id` takes a message from a contact form and, unlike the routes above, stores something. Its `404` is the one above ([0016](0016-form-messages.md)). Amended 2026-12-29 (D15.1).

**Admin routes** are one set for all types, under `/admin/content/entries`, for any signed-in admin user:

| Route | Does |
| --- | --- |
| `GET /`, `POST /` | List, with the parameters below; create |
| `GET /:id`, `POST /:id`, `DELETE /:id` | Read with the draft; save the whole draft; delete |
| `POST /:id/publish`, `/unpublish`, `/duplicate` | As named |
| `GET /:id/versions`, `GET /:id/versions/:number` | History; one version with its content |
| `POST /:id/versions/:number/restore` | Copy a version into the draft |
| `POST /:id/preview-token` | A token to preview the draft or one version ([0009](0009-live-preview.md)). Amended 2026-12-25 (D6.1) |

A create sends `{ type }` and the same keys as a save but `revision`. For the type `product`, it sends `{ type, product_id }` and nothing else, and gets the entry that the product has already, if there is one. A `product_id` that there is not gets a `404`. Duplicating such an entry is refused with `400` and the type `not_allowed` ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.1). For the type `settings`, it sends `{ type, sales_channel_id, copy_default }` and nothing else, and gets the set of that channel, which it makes if there is none. Without a channel, or with `null`, that is the default set. A channel that there is not gets a `400` in Medusa's own form, and a `copy_default` that has nothing to copy is `invalid_content` with the code `nothing_to_copy`. A type without a role refuses both keys with `unknown_field`. Amended 2026-12-29 (D13.2). For the type `menu`, it sends `{ type, title, role, sales_channel_id, copy_from }` and nothing else, and gets the menu of that place and channel in the same way ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.1). Duplicating a set, unpublishing it, a preview token for it and deleting the default one are refused with `400` and the type `not_allowed` ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.1).

A save sends `{ revision, title, slug, sales_channel_ids, fields, translations, blocks }`. Saving, publishing and restoring require `revision`. A response with an entry is `{ entry }`, with its `id`, `type`, `product_id` (the product that it describes, `null` for every other type; amended 2026-12-28 (D12.1)), `status` (`draft`, `published` or `changed`), `created_at`, `published_at`, `live` (`{ title, slug }` of the live version in the original, or `null`), `placements`, `draft` and `medusa_edits`, the live texts that were edited in Medusa, or `null` when they could not be read ([0007](0007-languages-and-translations.md)). The draft holds `revision`, `title`, `slug`, `sales_channel_ids`, `fields`, `translations`, `blocks`, `saved_at` and `saved_by`. A create and a save add `warnings` beside `entry`, in the form of the errors below. The draft in their answer has its blocks in the order they were sent, which is how a client matches a new block to its id. Amended 2026-12-22 (D1.3). Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D2.3). Amended 2026-12-23 (D3.1). Amended 2026-12-23 (D3.3). Amended 2026-12-23 (D4.1). Amended 2026-12-24 (D5.3).

The routes under `/admin/content/placements` set, list and remove what an entry is used for, such as a homepage ([0006](0006-sales-channels-and-placements.md)). Amended 2026-12-23 (D2.3).

The routes under `/admin/content/images` are the media library's, which belongs to no content type ([0011](0011-media-library.md)). Amended 2026-12-25 (D8.2).

Those under `/admin/content/form-messages` list, read and delete what visitors sent ([0016](0016-form-messages.md)). Amended 2026-12-29 (D15.2).

`GET /admin/content/definitions` returns `{ content_types, block_types }`, from which a form is built. Each has `type`, `label`, `description` (or `null`), `fields` and `together`, the groups of fields that are published all filled in or all empty. A field has `name`, `kind`, `label`, `required` and `translatable`, and the fields are in the definition's order ([0004](0004-block-and-field-definitions.md)). Amended 2026-12-24 (D5.1). Only a field of kind `select` also has `options`, a list of `{ value, label }`, of which a new block has the first. A group in `together` can have required fields, which are needed in any case: an empty one is reported once, as `required`, and not as `incomplete_group` too. Amended 2026-12-26 (D9.1). Only a field of kind `list` also has `fields`, those of its items in the same form, and it is never `translatable` itself. Amended 2026-12-26 (D9.2). It also has `item_label`, what to call one of its items. Amended 2026-12-26 (D9.3). Only a field of kind `number` also has `min`, `max` and `default`, and only one that counts while another field has a certain value has `only_when`, `{ field, value }`. Its `required` holds only then. Amended 2026-12-26 (D9.5). An option of a `select` and a field of kind `number` can also have a `description`, a text that says what it does or counts; the key is left out when there is none. Amended 2026-12-26 (D9.6). Only a block has `is_enabled`, which is `false` for one that is switched off: no new one can be added, and those on pages stay ([0012](0012-custom-blocks.md)). Amended 2026-12-26 (D10.4). Only a content type has `is_addressed`, which is `false` when its entries have no title, address and channels of their own ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.5). It also has `is_named`, which is `true` when their title is only a name for editors. A list that is a tree has `depth_field`, the name of the number that says how deep an item is. Amended 2026-12-29 (D14.1). Beside the two is `menu_places`, the option `menus` ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.6).

`GET /admin/content/links` tells what links that name a target lead to ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.5).

`GET /admin/content/storefronts` returns the storefronts of the plugin's option ([0009](0009-live-preview.md)). Amended 2026-12-25 (D6.1).

`GET /admin/content/languages` returns `{ languages, original }`: the languages that the store has now without that of the original, by code, each as `{ code, name }`, and `original` in the same form, or `null` without `defaultLocale` ([0007](0007-languages-and-translations.md)). A language that Medusa has no name for has its code as the `name`. Amended 2026-12-25 (D7.1).

The list is `{ entries, count, offset, limit }`. Its entries have no `medusa_edits` (amended 2026-12-23 (D3.3)). Only they, and those of `GET /admin/content/products`, have `translation_status`, a list of `{ locale, is_enabled, total, missing, outdated }` for the languages of `GET /admin/content/languages`, in the same order, which counts the draft's texts ([0007](0007-languages-and-translations.md)). Amended 2026-12-25 (D7.1). Amended 2026-12-28 (D12.5). The drafts in the list of entries leave out `fields`, `translations` and `blocks`, the last saved comes first unless `order` says otherwise, and `limit` is 20 unless given and at most 100. The body of a create or a save can be up to 5 MB, and the draft that it gives up to 4.5 MB ([0007](0007-languages-and-translations.md)). Medusa reads it before it checks the login. Amended 2026-12-22 (D1.3). Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D3.1). Amended 2026-12-23 (D4.1).

The list's parameters have Medusa's form, and an entry has to pass all of them. `type` takes one value, and `q` is looked for in the draft's title and slug. `id`, `status` and `sales_channel_id` take one value or several, at most 100 different ones; a sales channel finds the entries whose draft includes it, also those in all channels. `translations` takes one or several of `ready`, `not_started` and `incomplete`: all languages of the store that are on for the entry are ready, all of them are not started, or anything between. An entry without such a language is `ready`. Amended 2026-12-25 (D7.1). `created_at` and `updated_at` take `$gte`, `$gt`, `$lte` and `$lt` with an ISO 8601 date, and `updated_at` is when the draft was last saved, as `saved_at` is. `order` is `title`, `created_at` or `updated_at`, with a leading `-` for descending; titles are sorted without regard to capitals, and entries that are equal keep one order over all pages. An unknown parameter, status, state of translations, column or operator, a malformed date, or too many values, gets a `400`. The entries and their `count` are read as of one moment, and so is one entry, except for its `medusa_edits`. Amended 2026-12-23 (D4.1).

`GET /admin/content/products` returns `{ products, count, offset, limit }`: every product of Medusa, whether or not it has a description ([0013](0013-product-descriptions.md)). A product has `id`, `title`, `handle`, `description`, `thumbnail`, `status` and `created_at` as Medusa has them, `sales_channel_ids`, the channels that it is in now, and `entry`, `null` without a description. A product in no channel has `[]`. For a role without the permission to read sales channels, `sales_channel_ids` is `null`, because Medusa's own list leaves them out then; `null` never means all channels here, as it does in a draft. The entry is as in the list of entries, but its draft also has `fields` and `block_types`, the type of each block in order. `id` and `status` take one value or several, at most 100 different ones, and `status` also `none`, for a product without a description. `limit` is 20 unless given and at most 100. `q` is looked for where Medusa's own list of products does. `order` is `title` or `created_at`, with the last created first unless it says otherwise, and titles are sorted as the database does, like in Medusa's list. An unknown parameter, status or column, or too many values, gets a `400`. It asks for the permission to read products. The products and their entries are read one after the other, so a change in between can show an entry whose status was not asked for. Amended 2026-12-28 (D12.5).

Publishing and unpublishing return `{ entry }`, and restoring returns `{ entry, warnings }`, like a save. `published_at` is when the live version was published, not the first one. Publishing a revision that is already live publishes it again: it adds a version, moves `published_at` and sends the event. Unpublishing an entry that is not live changes nothing, sends no event and returns the entry, except that a set of site settings, live or not, is refused with `not_allowed` ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.1). Deleting returns `{ id, object: "entry", deleted: true }`. Amended 2026-12-22 (D1.4).

The history is `{ versions, count, offset, limit }`, the last published first, with the same limits as the list. A version has `number`, `revision`, `title`, `slug`, `published_at` and `published_by`, which has the form of `saved_by`. One version is `{ version }`, with its `sales_channel_ids`, `fields`, `translations` and `blocks` as well. Amended 2026-12-22 (D1.4). Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D3.1).

**Answers of our own,** sent by the route, because Medusa replaces the text of its conflict errors and drops our keys. Amended 2026-12-23 (D2.3):

- `409` with `{ type: "conflict", code: "revision_conflict", message, revision, saved_at, saved_by }`, where `saved_by` is `{ id, name }` or `null`, here and in a draft. `name` is the user's first and last name, or the email address of a user without one. Amended 2026-12-22 (D1.3).
- `400` with `{ type: "invalid_data", code: "invalid_content", message, errors }`, where each error is `{ path, code, message }` and `path` leads to the field: `slug`, `fields.seo_title`, `blocks.<block id>.fields.heading`. For a block without an id yet, its position stands in for the id. The path to an item of a list goes through its block: `blocks.<block id>.fields.questions.<question id>.fields.answer`, also with the position of an item without an id. Amended 2026-12-26 (D9.2). That to an item of a list in a content type starts at the entry: `fields.social_links.<link id>.fields.link`. Amended 2026-12-29 (D13.1). An error about one of several products has the path of their field, and the product's id in its message. Amended 2026-12-26 (D9.5). A `slug_in_use`, here and in the warnings of a save, also has `used_by`, `{ title, sales_channel_ids }`: a live entry that has the address, and the channels that it shares with this one, `null` for all. An admin sees every entry already, so it tells nothing new. Amended 2026-12-24 (D5.7).
- `400` with `{ type: "not_allowed", code: "entry_in_use", message, placements }`, for unpublishing a live entry that is placed, and for deleting a placed one, live or not. Not for a set of site settings, which always has a placement: unpublishing one and deleting the default get a `not_allowed` in Medusa's own form, without this code ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.1).
- `400` with `{ type: "not_allowed", code: "image_in_use", message, used_in }`, for deleting an image that is in use ([0011](0011-media-library.md)). Amended 2026-12-25 (D8.3).
- `400` with `{ type: "invalid_data", code: "invalid_form", message, errors }`, for what a visitor sent, where each error is `{ path, code, message }` and `path` is the name of the field ([0016](0016-form-messages.md)). Amended 2026-12-29 (D15.1).

Other errors have Medusa's own form, `{ type, message }`, with a `code` where there is one. A slug that leads to more than one entry in the key's channels gets a `400` with the code `sales_channel_required`. [0006](0006-sales-channels-and-placements.md) describes the errors about channels and placements. Amended 2026-12-23 (D2.2).

**Events** are `storefront_studio.entry.published`, `.unpublished` and `.deleted`, with `{ id, type, product_id, slug, locales }`. `product_id` is `null` for an entry that describes no product, and `slug` for one that does ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.1). It is `null` for settings too. Amended 2026-12-29 (D13.1). And for menus. Amended 2026-12-29 (D14.1). A publish that changed the slug adds `previous_slug`, and `locales` has the addresses in other languages ([0007](0007-languages-and-translations.md)). Deleting a live entry sends its slug; deleting one that is not live sends `null`. They are emitted after the change is committed. [0006](0006-sales-channels-and-placements.md) has the event for placements. Amended 2026-12-23 (D2.3). Amended 2026-12-23 (D3.2). [0011](0011-media-library.md) has the one for images, whose `entries` have the form of an entry's event. Amended 2026-12-25 (D8.4). [0016](0016-form-messages.md) has the one for a form's messages. Amended 2026-12-29 (D15.1).

**Extension points** are the workflows, exported from `medusa-plugin-storefront-studio/workflows`, and the publish workflow's `validate` hook, which gets the entry's id, type and content and can stop the publish by throwing a `MedusaError`. The names of the events are exported there too, as `EntryEvents`, `PlacementEvents`, `ImageEvents` and `FormEvents`. Amended 2026-12-22 (D1.4). Amended 2026-12-25 (D8.4). Amended 2026-12-29 (D15.1).

## Consequences

- One client, one renderer and one set of screens serve every content type.
- Adding keys is safe; renaming or removing one breaks storefronts and needs a major version after the first release.
- Sales channels, languages, menus and the preview add routes, parameters and keys to these shapes and do not change them.
- Saving a whole draft sends more data than a patch, and in return a save is either complete or refused.

## Alternatives

- Fields directly on the entry and the block: declined by the owner, because a custom field named `type` or `id` would clash.
- Admin routes per content type: declined by the owner; custom types would need generated routes.
- Saving only the changed fields: declined by the owner; order, undo and conflicts get harder to reason about.
- Events with only an id and a type: declined by the owner; a storefront needs both addresses to refresh its cache.

## Rules

- **Response shape.** Return the own fields of a type, a block or a list's item under `fields`, never beside the plugin's keys. Add keys to a published shape; do not rename or remove them.
- **Routes.** Store routes are under `/store/content`, admin routes under `/admin/content`, one set for every content type, with GET, POST and DELETE only. Products with their descriptions have routes of their own, under `products`; what is found by its placement, such as the homepage, settings and menus, has a store route of its own. Every change runs a workflow. (with: 0013, 0014)
- **Not live.** On store routes, answer an unknown type, an unknown slug, an entry that is not live, one that is in none of the request's channels, one that is off in the language of the answer and an address of another language with the same 404. Only the routes for the homepage, for settings and for menus fall back to the original, and only the preview with its token shows what is not live or off in a language. (with: 0007, 0009, 0014)
- **Live reads.** Read the live tables for one answer in one repeatable-read transaction, so that it is never half old and half new.
- **Own errors.** Send `revision_conflict` as 409, `invalid_content` as 400 with every error's `path`, `code` and `message`, `entry_in_use` as 400 with the `placements`, `image_in_use` as 400 with `used_in`, and `invalid_form` as 400 with its errors in the form of those of `invalid_content`, from the route itself. A `slug_in_use` also has `used_by`: the `title` of a live entry that has the address, and the `sales_channel_ids` that both are in, `null` for all. (with: 0011, 0016)
- **Events.** Emit `storefront_studio.entry.*` after the commit, with the id, type, `product_id` and slug, the addresses in other languages as `locales`, and `previous_slug` where a publish changed one. (with: 0007)
