# 0009. Live preview

- Status: accepted
- Date: 2026-12-25
- Supersedes: none

## Context

Editors have to see a draft as visitors will see it, on the real storefront. A draft is private, and no public route reads it ([0002](0002-entries-drafts-and-versions.md)). The storefront is another site than the admin, renders on its own server and belongs to the store's developer. How it is named, how it gets a draft and how the two windows talk is therefore a contract that others build on.

## Decision

**Storefronts are a plugin option,** a list:

```ts
storefronts: [
  { name: "Baltic Linen", url: "https://balticlinen.example/lv", sales_channel_ids: ["sc_…"], preview_path: "/preview", product_path: "/products/:handle" },
]
```

`url` is where the storefront's pages begin and can have a path, such as a country code, but no query, hash or login. A slash at its end is dropped. `sales_channel_ids` is left out for a storefront that shows all channels, and `preview_path` is `/preview` unless given. A malformed option stops the start with a message that names it, and so does an unknown key of a storefront, because a misspelt `sales_channel_ids` would mean all channels. Amended 2026-12-25 (D6.1). The option also says where live pages are, for the admin's links to them: a homepage is at `url`, and any other page at `url` and the option `paths.page` with its address ([0015](0015-menus-and-links-to-content.md)). Amended 2026-12-29 (D14.2). Without the option there is no preview and no link to a live page, and everything else works. Amended 2026-12-25 (D6.4). `GET /admin/content/storefronts` returns `{ storefronts }` with these five keys and `page_path`, where `sales_channel_ids` is `null` for all. The fifth, `product_path`, says where a product's page is ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.6).

**A token opens one version of one entry.** `POST /admin/content/entries/:id/preview-token` returns `{ token, expires_at }`, for the draft, or for the published version that `version` in the body names. The token is signed and not stored. Its key is derived from Medusa's `jwtSecret` for this purpose only, so it is no login, and a login is no preview token. It is valid for 15 minutes. Clients treat it as opaque.

**`GET /store/content/preview/:id`** takes the token in the header `x-storefront-studio-preview-token`, beside the publishable key, and `locale` and `sales_channel_id` like the other store routes. It returns `{ entry }` in the form of a live entry with its blocks ([0005](0005-the-content-api.md)), made from the version's content:

- `slug` can be `""` and `published_at` can be `null`, and a value that a publish would refuse is allowed or in its empty form. `published_at` is when the live version was published, and for a token that names a version, when that one was. A block of a type that is gone is left out. Amended 2026-12-25 (D6.1).
- Translations come from the version, field by field, with the original for what is missing and for a field that is switched off in Medusa's settings, as on the live page ([0007](0007-languages-and-translations.md)). A language that is switched off for the entry is shown, because its editor needs to see it, but is not in `alternates`, as on the live page. Amended 2026-12-25 (D6.1).
- The version says only which images it shows: the images and their alt texts, also in a language, are the live ones from the library and from Medusa, because an image has no draft ([0011](0011-media-library.md)). Amended 2026-12-25 (D8.4).
- The channels are the version's own, so a draft can leave the key's channels while the live page is still in them. Amended 2026-12-25 (D6.1). Those of a product's description are the product's now, for every version, and the product does not have to be published ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.3).
- A missing, malformed or expired token, and one for another entry, give one answer: `401` with the code `invalid_preview_token`. An entry that is gone or in none of the request's channels gives the usual `404`, and so does the description of a product that is gone. Amended 2026-12-28 (D12.3).
- Every answer of the route, also an error, has `Cache-Control: no-store`. An error that Medusa gives before the plugin's middleware, such as the `400` for a missing publishable key, does not. Amended 2026-12-25 (D6.1).

**The storefront's preview page** is at `url` and `preview_path`, with `type`, `id` and `token` in the query, and `locale` for a language other than the original. The token is in the address because browsers block another site's cookies in a frame. The page fetches on its server, sends `Referrer-Policy: no-referrer`, is neither cached nor indexed, and names the admin's address in `frame-ancestors`, so that no other site can show it. With a refused token it still connects to the editor, or a new token could not bring it back.

**The windows talk by `postMessage`,** with `{ source: "storefront-studio", type }`:

| From | `type` | Means |
| --- | --- | --- |
| page | `ready` | It listens |
| editor | `refresh` | The draft was saved, or the alt text of an image: fetch it again (amended 2026-12-25 (D8.7)) |
| editor | `token`, with `token` | Use this one from now on |

Each side names the other's exact origin when it sends, and checks origin and window when it receives. The page then fetches again without a reload and keeps its scroll position. The editor renews the token before it expires, and goes on trying after a failure. A link in the framed page does not lead away from it. The frame has a `sandbox` that keeps it from replacing the admin. It also keeps the page from sending forms and opening windows, because either would lead away. This holds only for a storefront with another origin than the admin's: the page runs its scripts and keeps its own origin, so on the admin's origin it could reach the admin and remove the `sandbox`. Such a storefront has to be as trusted as the admin. Amended 2026-12-25 (D6.3).

The page says `ready` each time it is loaded, and the editor then sends what it missed: the token if it has a newer one, or else `refresh` if the draft was saved since. It answers so at most three times a minute, because a page that wrongly reloads for each message says `ready` again each time. A page that does not say it within 10 seconds counts as one that does not answer. It is hidden, and the editor says what to check, until it does. Amended 2026-12-25 (D6.3).

## Consequences

- The preview shows what the storefront really renders, about as late as the autosave.
- A leaked link shows one version for at most 15 minutes, and cannot be revoked earlier, except by changing `jwtSecret`. It can appear in the logs of the storefront's host.
- A page opened in a new tab works until its token runs out.
- A storefront previews only entries in its key's channels. When the option and the key disagree, it answers `404`.
- D7 adds the language, D11 earlier versions and D12 products, without a new contract.

## Alternatives

- One address and a separate map of channels to addresses: declined by the owner; a list says the same in one place.
- A token stored in the database: declined by the owner; it could be revoked, but needs a table and a migration.
- A token for 60 minutes: declined by the owner; a leaked one would last longer.
- A cookie, as in Next.js's draft mode: declined by the owner; browsers often block it in a frame.
- A token that works whatever the channel: declined by the owner; every store route follows one rule.
- Sending each keystroke to the frame: declined in the spec; every block would have to render in the browser.

## Rules

- **Preview token.** Sign it with a key derived from `jwtSecret` for previews only, for one entry and its draft or one version, for 15 minutes. Take it from the header, answer every unusable one with the same `401`, and never log it. (with: 0002)
- **Preview answers.** Return a version in the shape of a live entry, only to a key that has one of its channels, and always with `no-store`. (with: 0005, 0006)
- **Preview messages.** Send to the other window's exact origin, and check origin and window on receipt. Do not loosen the frame's `sandbox`. Add message types; do not change the ones there are.
