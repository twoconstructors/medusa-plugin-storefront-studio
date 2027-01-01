# 0020. Custom content types

- Status: accepted
- Date: 2027-01-01
- Supersedes: none

## Context

Pages, product descriptions, site settings and menus are types of the plugin itself. A store can need others, such as shop locations, events or recipes, with a list, an editor, languages, a preview and addresses like those of a page. [0012](0012-custom-blocks.md) gave stores blocks of their own, and foresaw content types on the same registry and the same transaction. The helpers, what a stored link looks like and what the Store API returns are expensive to change once stores use them. The blog will need most of it too.

## Decision

**A content type of a store is a model in a module of the store, and a definition in the plugin's option `contentTypes`.** It works as a block of the store does, by record 0012: the same registry, the same checks at the start, the same rules for columns, names and prefixes, and the rows are written in the plugin's transaction. The helpers come from `medusa-plugin-storefront-studio/content-types`: `defineContentType`, `entryColumns`, `entryItemColumns` for the items of a list, and the same `field`.

**Every entry of such a type has a title, an address, sales channels and languages,** as a page has. A definition adds fields, and says with `hasBlocks: false` that there are no blocks. When a type gets that later, the blocks that its entries have are treated as those whose definition is gone. A type that describes a record of Medusa, or that has no address, is not for stores yet.

**A definition has `label` for one entry and `plural` for several,** both required, because no guess gives the right plural.

**A definition has its `path`,** such as `"/locations/:slug"`, and it is required. The option `paths` stays for pages and for Medusa's records. Two kinds of content cannot have the same path, or a link could not say which one it leads to.

**A link to an entry is stored as `<type>:<entry id>`,** such as `shop_location:sfentry_01…`, in the same way as `page:`. What is before the colon is a type when the id of an entry comes after it. For that reason a type cannot be called `http`, `https`, `mailto` or `tel`. It also cannot be called as one of the plugin's own types, as `collection`, `category`, `post` or `post_category`, which the plugin is going to have, or as `address` or `heading`, which are kinds of links in the admin. A link that leads nowhere has the code `unknown_entry`.

**A `date` is a day without a time and a time zone.** It is stored as the text `2027-01-31`, or `""`, in a `model.text()` that is not translatable. The Store API returns the text or `null`. Such a text sorts by itself, and no server and no browser can move it to the day before.

**The admin has one list and one editor for entries of any type with an address.** They ask the definition what there is: fields, lists, blocks. Only the homepage is a page's alone. The store's types are under "Your content" in the section's menu, at `/app/storefront/content/<type>`. The texts say "entry" in place of "page", and the name of the type stands where no grammar depends on it. Amended 2027-01-01 ([D23](../plan/D23.md)): they say the name of the type itself, such as "No shop locations yet", in sentences that need no "a" or "an".

**The fields `seo_title`, `seo_description`, `seo_image` and `hide_from_search`** are under Settings in the editor when a type has them, by their names, as those of a page are. All others are under Content, above the blocks.

**A type whose definition is gone** keeps its entries, as a block does by record 0012. It has no section, no editor and no answer in the Store API, its entries cannot be changed, published or duplicated, and a link to one leads nowhere. Deleting such an entry through the admin API leaves its rows in the store's table, which the plugin cannot reach.

## Consequences

- A store gets a content type with a model, a migration and a definition. It gets no filter and no order by its own fields, neither in the admin nor in the Store API, and no relations between entries.
- The blog's posts need only what is theirs: their date, their categories and their routes. A `post` is a type of the plugin, with its own place in the menu.
- What is written for the editor of a page is for all types. A test of the editor with a page does not prove it for a type with fields and lists of its own; `content-types-editor.spec.ts` does.
- Medusa takes the window's title and its breadcrumb from a file of the admin, so they say "Your content" for every type.

## Alternatives

Chosen by Claude while the owner was away, for the owner to look at, in [the plan](../plan/D20.md):

- The helpers at `/blocks`: `itemColumns` would be two things there, because a block's item has a `block_id`.
- One name for a type: it reads wrong in the menu or in the link picker.
- The path of a store's type in the option `paths`: two places for one type, and a typing mistake in its name would be an error far away from the type.
- `entry:<id>` as a link: nothing could say what it leads to before it was looked up.
- `model.dateTime()` for a date: it has a time zone, which a birthday or an opening day does not.

## Rules

The rules that follow from this record are in [content.md](../../.claude/rules/content.md) and [admin.md](../../.claude/rules/admin.md), each with the number of its records.
