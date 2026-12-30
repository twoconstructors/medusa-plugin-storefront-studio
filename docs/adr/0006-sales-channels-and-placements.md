# 0006. Sales channels and placements

- Status: accepted
- Date: 2026-12-23
- Supersedes: none

## Context

One Medusa backend can serve several storefronts, each with its own publishable key and sales channels. A page may belong to all of them or to some, and each storefront has a homepage; later each has its own settings and menus. The tables for an entry's channels exist ([0002](0002-entries-drafts-and-versions.md)), but nothing reads them yet, so every page is visible everywhere.

## Decision

**A page's channels are content.** The draft has `sales_channel_ids`: `null` for all channels, also when the key is missing, or a list of ids. It is saved, published, restored and duplicated with the rest. Publishing writes it to `all_channels` and `storefront_studio_entry_channel`. An empty list (`required`) or a channel that does not exist (`unknown_channel`) is a warning on a save and an error on a publish, at the path `sales_channel_ids`. An entry that describes a product has no channels of its own, because the product has them: only `null` is accepted there ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.1). Nor has a set of settings, whose placement says which channel it is for ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.1).

**Addresses.** Two live entries of one type may have the same address in a language ([0007](0007-languages-and-translations.md)) only when they share no channel. An entry in all channels shares every channel. The lock stays on type and slug ([0003](0003-publishing.md)), so it covers every channel and language. Amended 2026-12-23 (D3.2).

**A placement says which entry a channel uses in a role.** The table `storefront_studio_placement` has `role`, `sales_channel_id` and `entry_id`; a `null` channel is the default, for every channel without a placement of its own. Unique indexes allow one default per role and one placement per role and channel. The roles so far are `homepage`, for entries of type `page`, and `settings`, for those of type `settings`. A placement for settings is made with its entry, also while that is a draft, and deleted only with it. What this record says below of setting, removing and undoing a placement, of an entry that is placed and of the event is about `homepage`; [0014](0014-site-settings.md) says how `settings` differs. Amended 2026-12-29 (D13.1). Menus have a role for each place, such as `menu:header`, whose placements follow the rules of `settings` ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.1).

**Placements change at once,** without a publish, and point only to a live entry. The default needs an entry in all channels; a channel's own needs one that is in that channel. The default can be replaced but not removed. A channel's own can be removed, and the default takes over.

**An entry that is placed stays available.** Unpublishing it while it is live, and deleting it in any state, is refused with `400`, `{ type: "not_allowed", code: "entry_in_use", message, placements }`. Unpublishing one that is already offline changes nothing, as for any entry. Publishing it with channels that no longer cover its placements is an `invalid_content` error with the code `entry_in_use` at `sales_channel_ids`. Undoing the creation of an entry that was placed since leaves the entry. Amended 2026-12-23 (D2.3).

**Locks.** Setting a placement locks the entry's row, as a publish does, and then the role and channel, with an advisory lock. Removing one takes only the lock on role and channel, and reads the placement again under it. Undoing a publish or an unpublish reads the entry's placements under the lock on its row, and leaves the entry alone when the state to restore would not cover one of them; an offline state covers none. Amended 2026-12-23 (D2.3). A create of settings, and the undo of one, take the lock on role and channel too. Amended 2026-12-29 (D13.1).

**Undoing.** When a later step of a workflow fails, the old placement is put back, with its old id, under the same locks, or the new one removed if there was none. A placement that was set again since is left as it is. When two changes to one role and channel overlap and both fail later, undoing the second puts back what it found: the first one's choice, although that change reported an error. When the old entry has gone offline, has left the channel or was deleted since, the change stays, and the log says so. No event is sent for a change that stays in this way, because its workflow failed: a subscriber does not hear of it, as it does not of a page that undoing a publish takes offline. Amended 2026-12-23 (D2.3).

**Admin routes** are `GET` and `POST /admin/content/placements` and `DELETE /admin/content/placements/:id`. A post `{ role, sales_channel_id, entry_id }` sets or replaces one and returns `{ placement }`, with its `id` and the three keys of the post, which are all required. A replacement gets a new id, so that a delete from an outdated list gets a `404`. Setting the entry that is already there keeps the id. An unknown entry gets a `404`, and an unknown role or channel, or an entry that cannot be used there, a `400` in Medusa's own form. The list is `{ placements, count, offset, limit }`, by role with the default first, with the limits of the other lists. Deleting returns `{ id, object: "placement", deleted: true }`. Each entry in the admin API has `placements`, a list of `{ id, role, sales_channel_id }`. Amended 2026-12-23 (D2.3).

**Store routes** answer for the channels of the publishable key, or for the one that `sales_channel_id` names. A channel outside the key, and a key without channels, get a `400`, as on Medusa's product routes. For a key with several channels and none named:

- the list has the entries of all of them, each once;
- a slug that matches more than one entry in the language of the answer gets a `400` with the code `sales_channel_required`; amended 2026-12-23 (D3.4);
- the homepage is the default one, and so are the settings (amended 2026-12-29 (D13.3)).

`GET /store/content/home` returns `{ entry }` with its blocks, or the usual `404`. A homepage that is off in the language is returned in the original ([0007](0007-languages-and-translations.md)). Amended 2026-12-23 (D3.4). Every store entry has `is_homepage`, which is true for the homepage of the channel that the answer is for. No store answer has a channel's id.

**Event.** `storefront_studio.placement.changed` has `{ role, sales_channel_id, entry_id, previous_entry_id }`, sent after the commit. `entry_id` is `null` when a channel's own was removed, and `previous_entry_id` when there was none before. Setting the entry that is already there sends nothing. Its name is exported as `PlacementEvents.CHANGED`, beside the workflows. Amended 2026-12-23 (D2.3).

**A channel deleted in Medusa** loses its placements, through a subscriber. Its pages stay as they are: no key leads to the channel any more, and the next publish names it. Its own settings do not stay: they are deleted with their placement, by a workflow of their own, so that one of the two is still done when the other fails ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.2).

## Consequences

- Settings and menus add roles, but no tables for placements and no routes to set them. Amended 2026-12-29 (D13.3).
- A storefront can send visitors from the homepage's own address to `/`.
- A store that has a default homepage keeps one: its last page cannot be taken offline.
- A key without a channel worked before and is refused now.
- When undoing a failed publish takes an entry offline because its address was taken, its placement stays, also one that was set since the publish, and `/store/content/home` answers `404` until the entry is published again. Amended 2026-12-23 (D2.3).
- When a channel gets its first own homepage or loses its own, `is_homepage` of the default one changes for that channel too. The event does not name that page: a storefront that caches has to fetch it again whenever `sales_channel_id` is not `null` and `entry_id` or `previous_entry_id` is. Amended 2026-12-23 (D2.4).
- A placement that is set in the moment in which its channel is deleted can stay behind, and undoing a change can put one back whose channel is deleted: the undo does not check the channel. Its entry then counts as in use until an admin removes the placement. Amended 2026-12-23 (D2.3).

## Alternatives

- Two keys, `all_channels` and `sales_channel_ids`: declined by the owner, because they can contradict each other.
- Refusing a save that names a deleted channel: declined by the owner; one deleted channel would block every save of the page.
- Any live page as the default homepage: declined by the owner; some channels would have none.
- Routes for homepages only: declined by the owner; settings and menus would need their own.
- Serving a key without channels the pages that are in all channels: declined by the owner, to match Medusa's product routes.

## Rules

- **Channels.** A draft's `sales_channel_ids` is `null` for all channels. Every store route filters by the channels of the publishable key and never returns a channel's id. Live entries of one type may share an address in a language only when they share no channel. (with: 0003, 0007)
- **Placements.** Which entry a channel uses in a role is a row in the placement table, where a `null` channel is the default. Set a homepage's under the entry's row lock and then `pg_advisory_xact_lock` on role and channel; remove it under the second. Refuse any change that would leave a placed homepage offline or outside its channel. (with: 0003, 0014)
