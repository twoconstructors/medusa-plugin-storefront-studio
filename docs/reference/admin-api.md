# Manage content

[All pages of the reference](README.md)

These routes are for a signed-in admin user, and are the same for every content type.

**In a store with Medusa's roles,** these routes ask for the permission [`storefront_content`](admin.md#roles-and-permissions): a `GET` and a token for the preview for `read`, a create, a duplicate and a new redirect for `create`, a delete, of one or several, for `delete`, and everything else for `update`. The answer to a create or a change has the content, also for a role without `read`. An import of redirects asks for `create` and `update`. A role without it gets a `403`. A secret API key has the roles of the user who made it, so give that user's role what your script needs.

| Route | Does |
| --- | --- |
| `GET /admin/content/entries` | [Lists entries](#list-entries), with filters, sorting, `offset` and `limit` |
| `POST /admin/content/entries` | Creates one, from its `type` and any of the draft's content. One for [a record of Medusa](#describe-a-product-a-collection-or-a-category) also takes its id. [Site settings](#site-settings-through-the-api) are created without content |
| `GET /admin/content/entries/:id` | Returns the entry with its draft |
| `POST /admin/content/entries/:id` | Saves the whole draft |
| `DELETE /admin/content/entries/:id` | Deletes the entry and its history for good |
| `POST /admin/content/entries/:id/publish` | Makes the draft live. `today`, such as `2027-01-31`, is the date for [a post](admin.md#the-blog) without one, and the day in UTC when you leave it out. A post that was published before gets the date of its last published version instead. `ends_at` is when the entry goes offline again, `null` for never; without it, [an end](#publish-at-a-time) that is still to come stays |
| `POST /admin/content/entries/:id/unpublish` | Takes the entry offline; the draft, the history and what is scheduled stay |
| `POST /admin/content/entries/:id/schedule` | Keeps the draft as it is now, [to go live at a time](#publish-at-a-time), or changes that time |
| `DELETE /admin/content/entries/:id/schedule` | Cancels that; `404` when nothing is scheduled |
| `POST /admin/content/entries/:id/end` | Changes when a live entry goes offline, as `{ "ends_at": "…" }`, or `null` for never |
| `POST /admin/content/entries/:id/duplicate` | Creates a new draft from this one |
| `GET /admin/content/entries/:id/versions` | Lists the published versions, with `offset` and `limit`. `starts_at` is the time for which one was scheduled, `null` for one that was published by hand |
| `GET /admin/content/entries/:id/versions/:number` | Returns one version with its content |
| `POST /admin/content/entries/:id/versions/:number/restore` | Copies a version into the draft |
| `POST /admin/content/entries/:id/preview-token` | Returns a token [to preview the draft](preview.md#preview-a-draft) or one version |
| `GET /admin/content/products` | [Lists the products](#list-products-with-their-descriptions) of your Medusa store with their descriptions, with filters, sorting, `offset` and `limit` |
| `GET /admin/content/collections/:id`, `GET /admin/content/categories/:id` | Returns [one of them with its content](#describe-a-product-a-collection-or-a-category) |
| `GET /admin/content/links` | [Describes the targets](#write-a-link) of links: their names, addresses and languages, and whether visitors can reach them |
| `GET /admin/content/storefronts` | Returns `{ storefronts }`, [the option](options.md#storefronts) with all its keys, `page_path`, which is [`paths.page`](options.md#paths), and `paths` with the path of each type that has addresses, and with that of a `collection` and of a `category`, by its name: `sales_channel_ids` is `null` for all channels |
| `GET /admin/content/languages` | Returns `{ languages, original }`: the store's languages that pages can be translated to, each as `{ code, name }`, and in the same form your `defaultLocale`, or `null` without it |
| `GET /admin/content/version` | Returns `{ version, newer_version, checked_at }`: the installed version of the plugin, a newer one or `null`, and when [npm](options.md#newer-versions) last answered. `checked_at` is `null` when it has not, or with `updateCheck: false`. Asking this route can ask npm |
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
- **`400`, `code: "invalid_content"`:** `errors` lists every problem with its `path`, such as `blocks.<block id>.fields.heading`, a `code` and a `message`. A path into a list goes on with the item, as in `blocks.<block id>.fields.questions.<question id>.fields.answer`. A block or an item without an `id` has its position there, from 0. `duplicate_id` is at an `id` that is there twice or that another page has, `invalid_id` at one that the server cannot have given, and `too_many_items` at a list with more than 100 items. `slug_in_use` also has `used_by`, with the `id` and the `title` of the page that has the address. The path `sales_channel_ids` has the codes `required` for an empty list, `unknown_channel` for a channel that does not exist, and `entry_in_use` for channels that leave out one where the page is the homepage. `unknown_image` is at a field with [an image that does not exist](#images), and `invalid_option` at a choice whose value is not one of [its options](#content-types-and-blocks). `invalid_number` is at a number that is not a whole one in its range. A field with products has `too_many_items` for more than 100, `duplicate_id` for a product that is there twice, and one `unknown_product` for each that does not exist, with its id in the message. A collection that does not exist gives `unknown_collection`. A link to something that does not exist has `unknown_page`, `unknown_entry`, `unknown_product`, `unknown_collection` or `unknown_category`. A category of a post that does not exist is no error: a publish leaves it out. One answer lists at most 1000 products and collections that do not exist, and a publish is refused until there are none. `invalid_id` is at such a field too, for an id with more than 100 characters. `unknown_block` is at the `type` of a block that has no definition, `unknown_field` at a field that its definition does not have, and `disabled_block` at the `type` of a new block that is [switched off](blocks.md#switch-off-change-or-remove-a-block). What the stored draft has already, unchanged and in the same block, is not refused for its definition: a save keeps it, and `warnings` has the same path and code. Only a warning, never an error, is `hidden_address`, for an address like `products/towel`: by [the option `paths`](options.md#paths), the `path` of a store's own type or a storefront's `product_path`, something else is at addresses like it, and your storefront's code decides which one visitors see.
- **`400`, `code: "entry_in_use"`:** the page is a homepage, so it cannot be unpublished or deleted. `placements` says where.

## Publish at a time

```json
{ "revision": 3, "starts_at": "2027-01-31T09:00:00+02:00", "ends_at": "2027-02-07T00:00:00+02:00" }
```

Send this to `POST /admin/content/entries/:id/schedule`. What goes live is the draft as it is now: later edits stay in the draft. It is checked as a publish is, and again when it goes live. What was scheduled before is replaced, and a publish by hand takes it away.

- **`starts_at`** is when it goes live, up to a minute later. **`ends_at`** is when it goes offline again. Without it, the end that there is stays; `null` is for never. Both have to be in the future, or the answer is `invalid_content` with the code `not_in_future` or `ends_before_start` at the time.
- **Without `revision`,** only the times of what is scheduled change, and not its content.
- **`day`,** such as `2027-01-31`, is the date for [a post](admin.md#the-blog) without one. Without it, that is the day of `starts_at` in UTC.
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

## Old addresses

An entry that is not in a list also has the addresses that it had while it was published, the last one first:

```json
{ "old_addresses": [{ "locale": null, "slug": "about", "stopped_at": "2027-01-01T10:00:00.000Z" }] }
```

`locale` is `null` for an address of the original, which counts in every language. [A storefront sends visitors](store-api.md#get-storecontentredirectstypeslug) from there to the page. An address that the page gets back is no longer in the list. `old_addresses` is `null` when it could not be read; the rest of the answer is right, and a change that you sent is saved. Nobody can add or remove one by hand. For any other address there are [redirects](#redirects).

## Redirects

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

### Delete several

`POST /admin/content/redirects/batch` takes the ids of up to 10,000 redirects, and deletes all or none of them:

```json
{ "delete": ["sfredirect_01…", "sfredirect_02…"] }
```

The answer is `{ deleted: { ids, object: "redirect", deleted: true } }`. When one of them is gone already, it is a `404`, and nothing is deleted. `POST /admin/content/form-messages/batch` does the same for [form messages](#form-messages), with the `object` `form_message`.

### Import redirects from a file

Two requests, as for Medusa's import of products:

1. **Send the file** to `POST /admin/content/redirects/imports`, as `file` in a `multipart/form-data` body. Nothing changes yet. The answer is a `202` with a `transaction_id` and the `summary` of what it would do: how many redirects are `created`, `updated` and `unchanged`, and `left_out`.
2. **Confirm it** within an hour, with an empty `POST /admin/content/redirects/imports/:transaction_id/confirm`. The import is done when the answer, a `202`, is there. Its `summary` has what was done: the import looks again at what is stored by then. The user who sent the file gets a notification in the admin. A second confirmation gets a `404`.

- **The file** is a CSV file in UTF-8, up to 5 MB and 10,000 lines. Its columns are the old address, where it leads, and the name or the id of a sales channel, or nothing for all. Commas, semicolons and tabs work between them, and the first line can name the columns. Of an old address with a domain, the part after the domain is taken. Where it leads is always a typed address, such as `/products/towel`, which does not follow a product to a new one.
- **A redirect that is there already** for the address and the channel is changed, so the same file can be imported again.
- **`left_out`** has each line with a mistake, as `{ line, path, code, with_line }`. The codes are those above, and `repeated`, `leads_to_itself` and `ambiguous_channel` for a name that several channels have. `with_line` is the line that it does not go together with. The other lines are imported.
- **A file that cannot be read** is refused with a `400` and the code `redirect_file_too_large`, `redirect_file_not_utf8`, `redirect_file_empty`, `redirect_file_too_long` or `redirect_file_open_quote`.

## Describe a product, a collection or a category

An entry of the type `product`, `collection` or `category` is for one record of Medusa. Create it with the record's id, as `{ "type": "collection", "collection_id": "pcol_01…" }`, or with `product_id` or `category_id`. After that, it is saved, translated, published and restored as a page is.

- **The first draft** has Medusa's plain description and its translations, so send no content with the request. A collection has no description in Medusa, and its draft starts empty.
- **Each record has one entry at most.** When there is one already, it is returned as it is.
- **Its name and address are Medusa's,** and so are the sales channels of a product. A save with a `title`, a `slug` or `sales_channel_ids` is refused with the code `belongs_to_product`, `belongs_to_collection` or `belongs_to_category`. It cannot be duplicated either.
- **When the record is deleted** in Medusa, its entry is too, for good, also if Medusa restores the record later.
- **A role** needs Medusa's permission to read products, collections or categories, whichever it is, and `storefront_content:create` to create one.

`GET /admin/content/collections/:id` returns `{ collection: { id, title, handle, entry } }`, and `GET /admin/content/categories/:id` returns `{ category: { id, name, handle, description, status, entry } }`. `entry` is as in [the list of products](#list-products-with-their-descriptions), `null` when there is none. `status` says whether visitors see the category: `available`, `inactive` or `inactive_above`, as for [a link](#write-a-link). In a store with Medusa's roles and permissions, they need `product_collection:read` or `product_category:read`, and `storefront_content:read`.

## Site settings through the API

[Site settings](admin.md#site-settings) are entries of the type `settings`: one default set, and at most one for each sales channel. Create a set first, which takes nothing but these keys:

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

## Menus through the API

[Menus](options.md#menus) are entries of the type `menu`: for each place at most one default, and at most one for each sales channel. Create one first, which takes nothing but these keys:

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

## List entries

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

## List products with their descriptions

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

## Translations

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

### Texts edited in Medusa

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

An empty text is one that is missing. `medusa_edits` is `null` when Medusa's texts could not be read, so that nobody knows; the rest of the answer is right, and a change that you sent is saved. A publish does not overwrite these texts unseen: it is refused with the code `changed_in_medusa` at each path, until the draft settles it. [The editor](admin.md#the-editor) offers that at the text. Through the API, there are these ways:

- **Keep Medusa's text:** save it as the translation's `value`.
- **Keep the draft's:** save the text from `medusa` as `replaces`, beside the `value`: `{ "value": "Über uns", "replaces": "Wir über uns" }`. An empty `value` removes the text. When the text changes in Medusa again after that, the publish is refused again. A publish uses `replaces` up, and the draft is returned without it. Load the draft again after a publish: a `replaces` in an older copy counts as a new decision.
- **Remove the block,** or the item of a list: its texts go with it.

Unpublishing a page also removes the texts that were changed in Medusa. A field that is switched off in Medusa's translation settings is served in the original, is not listed and does not stop a publish.

## Homepages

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

## Write a link

A field of the kind `link` takes an address, or a page, another entry, a product, a collection or a category by its id:

| Link | Leads to |
| --- | --- |
| `https://…`, `http://…`, `/contact`, `mailto:…`, `tel:…` | That address |
| `page:sfentry_01…` | A page, by the id of its entry |
| `post:sfentry_01…`, `post_category:sfentry_01…` | A post, or a category of posts, by the id of its entry |
| `shop_location:sfentry_01…` | An entry of [your store's own types](content-types.md#your-own-content-types), by its type and its id |
| `product:prod_01…`, `collection:pcol_01…`, `category:pcat_01…` | One of Medusa's, by its id |

What it names has to exist when you publish; a save only warns. It does not have to be visible: [the Store API](store-api.md#get-storecontententriestypeslug) gives no link to it until it is. A change of its address, or of whether it can be seen, needs no new publish, so refresh what you cache after [events of entries](events-and-workflows.md#react-to-changes) and after Medusa's own of products, collections and categories. A link in a rich text can only be an address.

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

## Images

The media library has the images that content can use. The files are in Medusa's own file storage, and [a live store needs another one than the default](options.md#file-storage).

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
- **An image has no draft.** To change it, send any of `name`, `alt` and `translations`, as `{ "alt": "Linen", "translations": { "de-DE": "Leinen" } }`. What you leave out stays, and an empty text removes the translation. When two people change one text, the last one wins. Visitors get a new alt text at once, and [an event](events-and-workflows.md#when-an-image-changes) names the live pages that use the image, as `used_in` counts them.
- **`translations`** has the alt text in each language of the store. It is also in Medusa, under Settings → Translations. A language that the store does not have is refused with the code `unknown_locale`, and your `defaultLocale` with `original_locale`, because its text is `alt`.
- **To use an image,** save its `id` in an image field of a draft, such as `seo_image`, or in a translation of one.
- **`used_in`** lists the entries that use it, as `{ id, type, product_id, collection_id, category_id, title, placements }` with the title of the draft, or the name of the product, the collection or the category that it is for. [Site settings](#site-settings-through-the-api) have no title, and their `placements` say whose they are. Listed are the entries whose draft names it, and those that are live with it. `usage_count` is their number. An image that was put into a live page through Medusa's own translations is not counted.
- **`earlier_versions`** lists the entries of which only earlier versions name it, with the same keys and the number of those versions as `count`. Restoring such a version after the image was deleted leaves a gap, which you have to fill before you publish.
- **An image in use cannot be deleted.** The answer is a `400` with `code: "image_in_use"`, a `message` and `used_in`.
- **An image that does not exist** can stay in a draft, for example after you restored a version. A save warns with the code `unknown_image` at the field, and a publish is refused with it, until you choose another image. In a language that the store does not have, and in your `defaultLocale`, it is only a warning.
- **Deleting** also removes the translations. When the file storage fails, the image is gone all the same, and the server's log names the file that is left over.

In a store with Medusa's roles and permissions, a role needs Medusa's permissions on files for this: `file:read`, `file:create` to upload, `file:update` to change an image and `file:delete`.

`GET /admin/content/images` returns `{ images, count, offset, limit }`, without `translations`, `used_in` and `earlier_versions`. Its parameters have the form of [those for entries](#list-entries): `q` for a text in the name, `type` with one or several, such as `image/png`, `is_used` with `true` or `false`, `created_at`, and `order` with `name` or `created_at`. The last uploaded comes first when you leave `order` out.

## Form messages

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

`keep_days` is [after how many days](options.md#how-long-messages-are-kept) messages are deleted, or `null` for never. `entry_title` is the page's title when the message was sent, or the product's for a description. The page itself can be gone. `locale` is `null` for the original, and `sales_channel_id` when it is not known. The list takes `q`, which looks in the three texts and the page's title, `entry_id` and `sales_channel_id` with one value or several, `created_at` with `$gte`, `$gt`, `$lte` and `$lt`, `limit`, `offset`, and `order`: `created_at` or `name`, with a leading `-` for descending. With `fields=id`, the messages have only their `id`, and `limit` can be up to 10,000 in place of 100.

## Content types and blocks

`GET /admin/content/definitions` returns `{ content_types, block_types, menu_places }`, which is all that a form for an entry or a block needs. `menu_places` is [the option `menus`](options.md#menus). This is the Hero, with two of its five fields:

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
- **`plural` and `path`** are only there for a content type. `plural` is the name for several entries of [your store's own types](content-types.md#your-own-content-types), and `null` for the plugin's. `path` is where a storefront has the entries of a type, also those of the blog, and `null` for `page`, whose path is [`paths.page`](options.md#paths), and for types without addresses.
- **`is_enabled`** is only there for a block. It is `false` for one that is [switched off](blocks.md#switch-off-change-or-remove-a-block): a new one is refused, and one that a draft has can still be edited.
