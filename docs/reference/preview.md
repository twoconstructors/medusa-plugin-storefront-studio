# The live preview

[All pages of the reference](README.md)

The editor shows a draft on your real storefront. For that, the storefront needs a page that follows the rules below, and [the option `storefronts`](options.md#storefronts) says where it is.

## The preview page

The editor opens the page at `url` and `preview_path` in a frame, with `type`, `id` and `token` in the query. [`medusa-storefront-studio-react`](../../packages/storefront/README.md#the-preview-page) connects a React storefront to the editor, and [`apps/storefront`](../../apps/storefront) is a complete example for Next.js. The page has to:

- **fetch [the draft](#preview-a-draft) on its server,** with the `id` and the `token`, and render it like a published page. When the token is refused, it still has to connect to the editor, which can then send a new one;
- **send three headers:** `Content-Security-Policy: frame-ancestors https://admin.example.com`, with the address of your Medusa admin, so that the admin can show the page in a frame and nobody else can; `Referrer-Policy: no-referrer`, because the page's address has the token; and `X-Robots-Tag: noindex`. It must not be cached either;
- **talk to the editor** with `postMessage`. Every message is `{ source: "storefront-studio", type }`. The page sends `ready` to `window.parent`, at the admin's exact address, each time it is loaded. The editor sends `refresh` after a save of the draft or of an image's alt text, and `token`, with a new `token`, before the old one expires. The page then fetches the draft again, without a reload. A page that reloads instead says `ready` again each time, and the editor stops answering that after three times in a minute. The page has to check that a message comes from the admin's address and from `window.parent`.

## Preview a draft

`GET /store/content/preview/:id` returns a draft, or an earlier version, as `{ "entry": … }` in the form of a published entry with its blocks, so that your storefront can render it with the same code. `:id` is the entry's id. It takes a token in the header `x-storefront-studio-preview-token`, beside the publishable key, and `locale` and `sales_channel_id` like the other routes.

The token comes from `POST /admin/content/entries/:id/preview-token`, for a signed-in admin user:

```json
{ "token": "…", "expires_at": "2026-12-25T10:15:00.000Z" }
```

It opens the draft of this one entry, as it was last saved, for 15 minutes. With `{ "version": 3 }` in the request's body, it opens that published version instead. Do not read anything from the token itself: its form can change. It is no login, and cannot be taken back before it expires, except by changing Medusa's `jwtSecret`, which also ends every admin's login. Fetch the preview on your server, and keep the token out of your logs.

What differs from a published entry:

- **What a publish would refuse is there,** or is empty: `title`, `slug` and any required field can be `""`, and a link, rich text or an image `null`. A value that is broken is in its empty form.
- **`published_at`** is when the page that is live was published, or `null` when none is. For an earlier version, it is when that one was published.
- **Texts** are those of the draft, and what is not translated is in the original, and so is a field that is switched off in Medusa's translation settings. A language that is switched off for the page is shown, so that its editor can see it. As on the live page, it is not in `alternates`. The alt text of an image is the one that is live, because an image has no draft.
- **The sales channels** are those of the draft too: a page that is in none of the request's channels gives the usual `404`, and so does one that was deleted.
- **The description of a product** is shown before the product is published, because it is written first. The key needs one of the sales channels that the product has now. Medusa's own Store API does not return such a product, so show the description and the blocks alone.
- **The content of a category** is shown before the category is active too, without its name and its products, which Medusa does not return either.
- **A token that is missing, changed, expired or for another entry** gives a `401` with `code: "invalid_preview_token"`. Get a new one and try again.
- **Nothing may be kept:** every answer of this route has `Cache-Control: no-store`, also an error. An error that Medusa gives before the route, such as the `400` for a missing publishable key, does not.
