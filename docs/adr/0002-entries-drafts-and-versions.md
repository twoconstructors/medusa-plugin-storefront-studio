# 0002. Entries, drafts and versions

- Status: accepted
- Date: 2026-12-22
- Supersedes: none

## Context

Pages come first, but settings, menus, product descriptions, posts and types a store defines follow, and all of them need drafts, history, languages and sales channels. Medusa's Translation Module has no drafts: what it stores is live. Tables are expensive to reshape once stores have run the migration, so their shape is fixed now for all of these types.

## Decision

**Everything an editor creates is an entry.** One module, `storefrontStudio`, owns the shared tables:

| Table | Holds |
| --- | --- |
| `storefront_studio_entry` | `type`, `title`, `slug`, `record_id`, `all_channels`, `published_at`: what is live; `texts_version_id`: the version whose translations Medusa has |
| `storefront_studio_entry_version` | `entry_id`, `number`, `status`, `revision`, `title`, `slug`, `content`, `created_by`, `updated_by`: the draft and every published version |
| `storefront_studio_entry_locale` | `entry_id`, `locale`, `slug`, `is_enabled` |
| `storefront_studio_entry_channel` | `entry_id`, `sales_channel_id` |
| `storefront_studio_entry_translation` | `entry_id`, `locale`, `total`, `missing`, `outdated`, `is_enabled`: how far the draft's translations are ([0007](0007-languages-and-translations.md)). Amended 2026-12-25 (D7.1) |
| `storefront_studio_page` | `entry_id`, `seo_title`, `seo_description`, `seo_image`, `hide_from_search` |
| `storefront_studio_product_description` | `entry_id`, `description` ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.1). |
| `storefront_studio_settings` | `entry_id` and the fields of a set of site settings ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.1). |
| `storefront_studio_menu`, `storefront_studio_menu_item` | `entry_id`; for an item also `rank`, `label`, `link` and `depth` ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.1). |

The images of the media library are not entries, and only their `alt` is translatable ([0011](0011-media-library.md)). Amended 2026-12-25 (D8.2). Which of them a version names is in `storefront_studio_image_usage`, which belongs to the entry. Amended 2026-12-25 (D8.3).

Each block type has a table too: `entry_id`, `rank`, `locales` and its own fields. A block of a store has its table in a module of the store, and its model a name of the store's ([0012](0012-custom-blocks.md)). Amended 2026-12-26 (D10.2). An entry that is not in all channels has a row in the channel table for each of its own ([0006](0006-sales-channels-and-placements.md)). A live entry has a row in the locale table for each language in its `translations`, with a `null` slug where the original's address is used; a language without a row is on, at that address ([0007](0007-languages-and-translations.md)). Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D3.2). Amended 2026-12-23 (D3.3).

The items of a list in a block ([0004](0004-block-and-field-definitions.md)) have a table of their own for each list, such as `storefront_studio_faq_item`: `entry_id`, `block_id`, `rank` and the fields of an item. In `content`, they are in the block's `fields`. Amended 2026-12-26 (D9.2). Those of a list in a content type, such as `storefront_studio_social_link`, have the same without `block_id`, and are in the entry's `fields`. Amended 2026-12-29 (D13.1). The products that a block names are no such items: they are one column with a list of their ids, `text[]`, and in `content` a list of texts. Amended 2026-12-26 (D9.5).

**The draft is one JSON snapshot.** `content` holds the entry's settings, its sales channels, its type's fields, its blocks in order and its translations ([0007](0007-languages-and-translations.md)). Content stored before there were channels has no key for them, which means all channels, and content stored before there were translations has none. Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D3.1). An entry always has exactly one version row with status `draft`; a partial unique index holds that. Published versions are rows with status `published` and a `number` that counts up within the entry. All are kept, without a limit.

**The live tables hold published content only.** Before the first publish and after an unpublish, the entry row's title is `""`, its slug, `published_at` and `texts_version_id` are `null`, `all_channels` is `true`, and there are no rows for its channels, languages, fields or blocks. `published_at` alone tells whether an entry is live: one that describes a product, and a set of settings, has no title and no slug when it is live either ([0013](0013-product-descriptions.md), [0014](0014-site-settings.md)). Amended 2026-12-28 (D12.1). Amended 2026-12-29 (D13.1). A public route reads live tables and never `content`. Amended 2026-12-22 (D1.2). Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D3.2). Amended 2026-12-23 (D3.3). The exception is the table of a block, or of a list, whose definition is gone: the plugin cannot reach it, so a publish, an unpublish and a delete leave its rows as they are. Nobody sees them, but those of a live page show again when the definition comes back, until the page is published ([0012](0012-custom-blocks.md)). Amended 2026-12-26 (D10.4).

**Revisions.** Each save raises the draft's `revision` by one. A published version keeps the revision it was made from, so "has unpublished changes" is a comparison of two numbers.

**A record of Medusa has at most one entry of a type.** `record_id` names it, and a partial unique index on `type` and `record_id` holds that ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.1).

**Slugs.** `slug` is the whole address of the page, without the leading slash. In this version the server's check allows one part: lower-case a–z, digits and single hyphens between them. The database stores plain text and does not enforce that, so addresses such as `about/team` can be allowed later without a migration.

**Empty texts.** Optional translatable columns are `""`, not `null`, because Medusa never translates a `null` original. Every field that a visitor reads as text, and every image and link, is marked `translatable()` from the first migration, because Medusa saves that list once.

**Deleting is permanent.** It removes the entry and every row that carries its `entry_id`; nothing is soft-deleted. `entry_id` has no foreign key, so the code clears every table itself. Amended 2026-12-22 (D1.2). It does not reach the table of a block or a list whose definition is gone, and leaves the entry's rows there ([0012](0012-custom-blocks.md)). Amended 2026-12-26 (D10.4). The messages that visitors sent from the entry carry its `entry_id` too, and stay ([0016](0016-form-messages.md)). Amended 2026-12-29 (D15.1).

## Consequences

- Drafts, history, languages and channels are built once and work for every type; a new type adds a table.
- A published version is kept after a block's definition has changed, but its content may no longer match. Restoring keeps what no longer matches, with a warning, as a save keeps what the stored draft has ([0012](0012-custom-blocks.md)). Amended 2026-12-22 (D1.1). Amended 2026-12-26 (D10.4).
- Lists search and sort drafts by the title and slug columns on the version row, which each save must keep equal to `content`.
- A deleted page cannot be recovered, except from a database backup. The admin asks for the title first.
- History grows without a limit. A clean-up can be added later without a schema change.

## Alternatives

- Draft rows in the live tables with a status column: declined, because translations have no drafts and a forgotten filter would make a draft public.
- One JSON column for published content as well: declined, because Medusa could not translate or query its fields.
- One table for all blocks: declined for the same reason.
- Medusa's soft delete: declined by the owner; it keeps hidden rows that only a developer can reach.
- Nested addresses now: declined by the owner for this version; the column leaves room for them.

## Rules

- **Entry tables.** Every table that belongs to an entry carries `entry_id`, list items included. The names of the plugin's own models start with `StorefrontStudio`; those of a store's blocks do not. Each model has an id prefix of its own. (with: 0012)
- **Drafts stay private.** Public routes read the live tables, never a version's `content`; only the preview with its token may.
- **One draft.** An entry has exactly one `draft` version, saved whole. A save keeps the version row's `title` and `slug` equal to its `content` and raises `revision` by one.
- **Slug.** Treat `slug` as the page's whole address, not one part of it; only the server's check limits its form.
- **Translatable columns.** Mark an entry's visitor-facing text, image and link columns `translatable()` in the migration that creates them, and store an empty optional one as `""`.
- **Deleting.** Delete an entry's rows for good, from every table that carries its `entry_id`, except that of a block or a list whose definition is gone, which the plugin cannot reach, and except form messages, which stay. (with: 0012, 0016)
