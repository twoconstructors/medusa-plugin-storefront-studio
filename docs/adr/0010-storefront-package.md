# 0010. Storefront package

- Status: accepted
- Date: 2026-12-25
- Supersedes: none

## Context

The Store API returns blocks and rich text as data ([0004](0004-block-and-field-definitions.md), [0005](0005-the-content-api.md)), and the preview needs a page that talks to the editor ([0009](0009-live-preview.md)). Every React storefront would write the same code for these. Once stores import a package, its name, its peers and its components are expensive to change.

## Decision

**A package of its own,** `medusa-storefront-studio-react` in `packages/storefront`, beside the plugin, because a storefront must not install Medusa's server. It is private until the owner decides to publish it. It is ready to be published, together with the plugin and in the same version ([0017](0017-releases.md)). Amended 2026-12-30 (D17.3).

**React is its only peer dependency,** in version 19, the only one that it is tested with; an older one can be added later without breaking a storefront (amended 2026-12-25 (D6.2)). It has no other runtime dependency. It works in any React framework and has:

- `ContentBlocks`, which takes `blocks` and `components`, a map from a block's type to a component of the storefront. The component gets the block's `id`, `type` and `fields`. A type without a component is left out.
- `RichText`, which renders the document that the Store API returns: only the nodes and marks that the server accepts, and never raw HTML. Its option `linkTo` gives a link another address, such as one with a language before it. Amended 2026-12-29 (D14.4).
- `PreviewConnection`, which does the page's side of the messages. The framework's own parts are given to it as functions: what to do on a refresh, and with a new token. It also gets the admin's address, and keeps the links of a page in a frame from being followed. Amended 2026-12-25 (D6.2).
- The types of the Store API's answers.

It loads nothing itself. A Product grid has only the ids of its products, so the storefront's own component asks Medusa for them; the package has the types. Amended 2026-12-26 (D9.5).

`ContentBlocks` and `RichText` have no state or effects, so that they render on a server. `PreviewConnection` is a client component in an entry point of its own.

**The example caches content under one tag,** when it has the secret `REVALIDATE_SECRET`. Its route `/api/revalidate` drops the tag, and a subscriber in `apps/store` calls it after the plugin's events and after Medusa's of products, collections, categories, sales channels and translations. It drops the tag again 5 seconds later, for an answer that was on its way during the change, and the cache is only in memory, because Next.js forgets on a restart what was dropped. One tag, because menus, links and settings put one entry's texts on many pages. A copy is never shown for longer than an hour, also when a call was lost. Previews, products and languages are not cached. Amended 2026-12-30 (D16.1).

**The Next.js parts are an example,** in `apps/storefront`: a private app with the App Router, whose live pages, preview page and security headers a store can copy. It is also what the browser tests use. Amended 2026-12-25 (D6.4). Its Product grid shows how to load products: in the chosen order, without those that Medusa does not return for the key's sales channels, cut at `limit` only then, and with the prices of the store's first region. Amended 2026-12-26 (D9.5). Its product page shows how to use a description ([0013](0013-product-descriptions.md)): it loads the product from Medusa, shows Medusa's plain text when there is no rich one, and the preview page shows the same with the draft. The product, its description and the products of a grid are always in the same language. Amended 2026-12-28 (D12.4). A language is the first part of an address, as in `/lv/par-mums`, `/lv/products/towel` and `/lv` for the homepage, and is left out for the original. It is the short form of the store's code, or the whole code where a store has two of the same language, and an address with a language that the store does not have is not found. A language comes before a page whose own address is the same, such as `it`. An address in the language of the originals leads to the one without it, except for a product, which is shown. Every link of the content that starts with `/` gets the visitor's language before it, unless it was typed with one. Amended 2026-12-29 (D14.4). Around every page, also in a preview, it shows the site settings ([0014](0014-site-settings.md)) and the menus for the header and the footer ([0015](0015-menus-and-links-to-content.md)) in the visitor's language, and leaves out what is empty. Around a page that is not found they are always in the original, because Next.js does not tell it the language, and a preview that shows only a problem has none. A page takes the default description and sharing image where it has none, and the default title only without one of its own; the picture of a product counts as its sharing image. An email address or a phone number gets a link only when the text is nothing else. When there are no settings and no menus, or they cannot be loaded, there is only the page. Amended 2026-12-29 (D13.4). Amended 2026-12-29 (D14.4).

## Consequences

- A storefront keeps its own markup and styles; the package decides neither.
- Next.js can be upgraded without a release of the package.
- A Next.js store copies files of the example, which the package's README lists. Amended 2026-12-30 (D16.2).
- The types are written by hand, so a test compares them with what the plugin returns.
- D9 to D15 add an example component for each block, and D16 completes the package. A type that names every built-in block, `BuiltInBlockComponents`, makes the type check fail when a storefront lacks one. Amended 2026-12-30 (D16.2).

## Alternatives

- Next.js helpers in the package: declined by the owner; they add a peer dependency and follow Next.js's releases.
- An entry point of the plugin: declined, because a storefront would install the plugin with its peers.
- Finished, styled blocks: declined in the spec; the storefront owns its components.

## Rules

- **Storefront package.** Keep React its only dependency, render on the server without state or effects, and put what needs the browser in the preview's entry point. Leave out unknown block types, and never render raw HTML. It loads no products. Framework code belongs in `apps/storefront`. (with: 0004, 0009)
