# 0014. Site settings

- Status: accepted
- Date: 2026-12-29
- Supersedes: none

## Context

Every page of a storefront shares a name, a logo, contact details, an announcement, social links and texts for search engines. They need drafts, history and languages as a page has ([0002](0002-entries-drafts-and-versions.md)), but they have no title and no address, and a channel can have a set of its own ([0006](0006-sales-channels-and-placements.md)). A placement leads only to a live entry now, so nothing says which channel a set is for before its first publish. Social links are a list, which only a block can have. The tables and the answer of the Store API are expensive to change once stores use them, and the menus will need the same things.

## Decision

**A set of settings is an entry of the type `settings`,** with its fields in `storefront_studio_settings`: `site_name`, which is required to publish, `logo`, `footer_text`, `email`, `phone`, `announcement`, `social_links`, `seo_title`, `seo_description` and `seo_image`. All but the list are translatable, and there are no blocks. The definition says that the type has no title, address or channels of its own. They are `""` and `null` in the draft, as for a product's description, and a save with anything else is refused with the code `not_in_type`.

**A content type can have lists,** in the form that a block's have ([0004](0004-block-and-field-definitions.md)). The table of an item has `entry_id` and `rank` but no `block_id`, and the path to an item is `fields.social_links.<id>.fields.link`. A social link is a `network`, a choice of `instagram`, `facebook`, `tiktok`, `youtube`, `x`, `linkedin`, `pinterest` and `other`, and a `link`, which is required and translatable, in `storefront_studio_social_link`.

**A placement with the role `settings` says whose set it is.** It is made with the entry, in one transaction, also while the set is only a draft, and stays as long as the entry. A `null` channel is the default set. The unique indexes of the table then hold that there is one set for each channel, drafts included. For this role, a placement whose entry is not live counts as none: the channel gets the default. The placement routes refuse to set or remove one of this role with `not_allowed`, and `storefront_studio.placement.changed` is not sent for it.

**Creating** is `POST /admin/content/entries` with `{ type: "settings", sales_channel_id, copy_default }` and nothing else. Without a channel, or with `null`, it is the default set. It takes the advisory lock on role and channel, and returns the set that is there, so repeating it is safe. An unknown channel gets a `400`, as for a placement. The first draft is empty, or with `copy_default: true` a copy of the default set's draft with its translations, in which the items get ids of their own. `copy_default` is refused for the default set, and when there is no default to copy, with the code `nothing_to_copy`. It is not looked at when the channel has a set already, which is returned as it is; whether it has one is decided under the lock, so a create that asked for a copy never stores an empty set. After that the two are not kept in sync. Amended 2026-12-29 (D13.2).

**Going back to the default** is deleting the channel's own set, for good, with its placement. The default takes over at once. The default set cannot be deleted, and no set can be unpublished, duplicated or previewed: each is refused with `not_allowed`.

**When a sales channel is deleted in Medusa,** the subscriber that removes its placements deletes its set for good. It looks first whether the channel is really gone, and again under the entry's lock. A create looks for the channel again once the entry is stored, as for a product ([0013](0013-product-descriptions.md)). The workflow behind it takes a role and a channel, so that it also serves later types with a role, and is exported, for a set that was left over after an error. It refuses a role that editors give, such as `homepage`, with `invalid_data`, because that entry is not the channel's own. Amended 2026-12-29 (D13.2). The menus are such a type: a channel can have one for each place, and unlike the default set, the default menu of a place can be deleted ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.1).

**The Store API** has `GET /store/content/settings`, which returns `{ entry }` in the shape of [0005](0005-the-content-api.md), with `title` and `slug` as `""` and `blocks` as `[]`. It is the channel's own set when that is live, and otherwise the default. A key with several channels gets the default unless it names one in `sales_channel_id`. Without a live set the answer is the usual `404`. The sets are never mixed: an empty field of a channel's set stays empty. In a language that is off for the set, the answer is in the original, as for a homepage. The routes under `/store/content/entries` answer `404` for the type.

**The default texts for search engines are applied by the storefront,** and not put into the answers for pages. A page without `seo_title` has its own title before the default one.

**Events** are those of an entry. They do not name the channel, so a storefront refreshes everything that shows settings after each one of this type.

**The screen** is a page in the plugin's section, as drawn, and not an editor over a list. `/app/storefront/settings` is the default set, and `/app/storefront/settings/:id` a channel's own. Opening it stores nothing; the first change creates the default set and then saves it. It has no preview. What is not drawn: "History", a drawer with the versions, what differs from the draft, and "Restore"; and a menu with "Delete these settings", which asks first. Languages are switched in the summary before a publish. A store with one channel sees no choice of set, unless a channel has a set of its own: one that was made when there were more, or left over after an error, must be found to be deleted. The choice is there too when it is not known how many channels there are, because they could not be loaded or the role may not see them. Amended 2026-12-29 (D13.7). The bar with the choice says which channels use the open set, and counts a channel whose own set is only a draft with those of the default. A new set is made by "Add for a channel" after the open form is saved, because a copy takes what is stored. It looks first whether the channel has a set by now, and then opens that one and says so. When it is not known which channels there are, or the role may not see them, the sets can be edited and deleted without their names, and none can be added. Amended 2026-12-29 (D13.7).

## Consequences

- Drafts, history, translations, images and their rules work for settings without a second set of code.
- Menus can use a type without an address, a list in a type, and a placement that is made with its entry.
- A change to the default does not reach a channel with a set of its own.
- A set that is deleted, also with its channel, cannot be recovered.
- Code that takes a placement as proof that its entry is live is wrong for this role.
- A network that is missing needs a new option, but no migration.

## Alternatives

- One column for each social network: declined by the owner; they would have no order, and each new network a migration.
- A form of its own, `{ settings }`: declined by the owner; one shape serves every type.
- The default SEO texts in the answers for pages: declined by the owner; every cached page would be out of date after a change.
- "Unpublish" for a channel's set: declined by the owner; deleting it is enough.
- Keeping the set of a deleted channel: declined by the owner; nothing leads to it.
- The channel in the draft's `sales_channel_ids`, with a placement made by the publish: declined, because no index could then hold that a channel has only one draft.
- Falling back to the default field by field: declined in the spec.

## Rules

- **One set.** Make the placement of a `settings` entry in the transaction that creates it, under the lock on role and channel, and remove it only with the entry. A create returns the set that is there, and looks for the channel again after the entry is stored. Delete the set of a deleted channel only after looking, under the entry's lock, whether the channel is really gone. (with: 0006)
- **Which set.** Serve the channel's own set only when it is live, or else the default, and never a mix of the two. Do not take a placement as proof that its entry is live. (with: 0005)
- **Types without an address.** Ask the definition whether a type has a title, an address and channels of its own; never compare the type's name for it. (with: 0002)
- **Default SEO texts.** Leave it to the storefront to use the settings' texts for a page, and never return them as the page's own.
