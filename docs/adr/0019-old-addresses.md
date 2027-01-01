# 0019. Old addresses

- Status: accepted
- Date: 2027-01-01
- Supersedes: none

## Context

A publish can change the address of a page in any language, and until now the old one answered with a `404` from that moment. Links on other sites and in search engines lead there. The plugin knows every address that a page had, so a store should not have to write redirects by hand.

An address was one part, such as `about`. Stores want `about/team` too, and the owner thinks of a tree of pages with parents for a later release, in which one change can move many pages.

## Decision

**A table of old addresses.** `storefront_studio_old_address` has a row for each address that an entry had while it was live and does not have any more: the entry, the language, the whole address and the moment it stopped. It belongs to the entry like every other table with `entry_id`, and goes with it.

**They come from a comparison.** A publish, an unpublish and the undo of each compare the live addresses before and after, in the original and in each language that has one of its own before or after, and write the difference in their transaction, under the entry's lock. What made the addresses change makes no difference, so a tree of pages can use it as it is. An undo puts back the rows that there were. When the page goes offline instead, because another has its address, the addresses that it had before the change are added.

**An address that the entry uses again is no old one,** and its row goes. When it is the original's, each language with another address gets a row for it instead, because the old original counted there too. One that another entry uses keeps its row, and works again when that entry leaves it.

**Who gets the visitor.** A live entry at the address always wins: there is no redirect then. Otherwise it is the entry that is live for this visitor, in one of the request's channels and in the language, and that left the address last. An old original counts in every language, because most languages have no address of their own; an old address of a language counts only there.

**A route of its own.** `GET /store/content/redirects/:type/:slug` answers `{ "redirect": { "url": "/about-us" } }`, and with the `404` of every other store route when there is nothing. A storefront asks it after a `404`. The answer of the entry's route does not change, so a storefront that does not know of redirects is not affected. `url` is made as that of a link ([0015](0015-menus-and-links-to-content.md)): with the option `paths`, without the language, and `/` for a homepage.

**Slashes.** An address is one or more parts with a slash between them, each of lower-case a–z, digits and single hyphens, and 255 characters in all. It is still one text: `about/team` has nothing to do with a page at `about`. In a request it is one parameter, so the slash is sent as `%2F`.

**Hidden addresses are a warning.** With slashes, a page can have an address that is also that of a product, a collection or a category by the option `paths`, such as `products/towel`. Which one the storefront shows is up to its code, so a save warns with `hidden_address` and a publish does not refuse it.

**Older pages.** A migration script finds the old addresses in the published versions. It adds only what is missing, so it can run again.

## Consequences

- A page can be moved without losing its visitors, as often as needed, and every old address leads straight to the current one.
- An address is never given back: an old one leads to its page until another page takes it or the page is deleted. Nobody can remove one by hand. A redirect that an editor types comes before it ([0024](0024-typed-redirects.md)). Amended 2027-01-01 (D26).
- The entry's route and the redirect are two requests, but only for an address without a page.
- What was deleted leaves no redirect.

## Alternatives

- Searching the versions for each `404`, without a table: declined. It reads JSON of every page for every wrong address, which bots ask for all day.
- Redirects in the answer of the entry's route, with another status: declined. It changes an answer that storefronts rely on.
- A list of redirects that an editor writes: a candidate for later. It can be a table beside this one. It is since 2027-01-01 ([0024](0024-typed-redirects.md)). Amended 2027-01-01 (D26).
