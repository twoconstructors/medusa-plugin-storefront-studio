# 0025. Typed redirects

- Status: accepted
- Date: 2027-01-01
- Supersedes: none

## Context

The plugin sends visitors on from an address that an entry had before ([0019](0019-old-addresses.md)). A store that replaces an older shop has other addresses too, such as `/shop/towel.html?id=12`, which no entry ever had. Only a person knows where these lead.

## Decision

**A table of its own.** `storefront_studio_redirect` has the old address as `path` and `query`, where it leads, and a `sales_channel_id` or `null` for every channel. It belongs to no entry, so it has no `entry_id`, and nothing of it is a draft: a change counts at once. Old addresses stay in their own table, because publishes write them and nobody types them.

**Where it leads** is either a target, as `reference` and `reference_id`, or a `url` that was typed. A target is looked up on each request, as that of a link ([0015](0015-menus-and-links-to-content.md)).

**One form for an address.** `parseAddress` gives the same for all ways to write one: without the slash at the end, letters of any language as they are and everything else encoded, and the parameters sorted. It is used for what is stored and for what a visitor asks for. A redirect applies when all parameters that it names are there.

**One redirect for an address in a channel,** which two unique indexes see to. A channel's own comes before one for all channels, and counts only for a request with that channel alone, as a placement does ([0006](0006-sales-channels-and-placements.md)). The one that names more parameters comes before both.

**No circles.** Every write takes one lock for all redirects, reads those at the same addresses and on the way from them, and refuses a typed address from which the way leads around in a circle, in any channel where the redirect counts. Only typed addresses can do that, because a target is never sent on from. A delete or a change can uncover a circle, as a channel's own redirect can hide another, so the store route follows the way too, and answers with `404`.

**One store route for everything.** `GET /store/content/redirects?path=…` takes the whole address and answers `{ "redirect": { "url", "is_typed" } }`, or the `404` of every other route. First comes an entry that is live at the address, and then there is no redirect: one of the type whose path, by the option `paths`, is the closest, because a storefront shows nothing else there; then the typed redirects; then the old addresses of each type that could be there. It gives the next step only, so that what is live in between is shown. The route of 0019 stays as it is.

**Languages.** A redirect counts in every language. The route knows nothing of how a storefront writes a language in an address, so the storefront asks without it, and also with it when it can be part of an old address. `is_typed` tells it that a `url` is meant as it is. Both together can make circles that the plugin cannot see, so a storefront with languages in its addresses follows the way before it sends a visitor on.

Amended 2027-01-02 (D39): a write read all redirects before, and now only those that it can meet.

## Consequences

- A storefront asks one question after a `404`, whatever had the address before.
- A save takes one query for each step of the way, which is short, however many redirects there are.
- A product, a collection or a category that is at the address of a redirect is not looked for: a storefront that has something there does not ask.
- A target that is gone leaves a redirect that leads nowhere. The list of the admin can show it.

## Alternatives

- Typed rows in the table of old addresses: declined. They have no entry, no moment and no language, and a publish would have to leave them alone.
- Patterns such as `/old/*`, and redirects for a time: not now, by the owner's choice. Both can be added as columns.
- Following the whole way and giving its end: declined. The plugin does not know that a product is live in between.
- A link as one text, as in a block: declined, because Medusa has two columns for such a target ([0023](0023-medusas-patterns-first.md)).
