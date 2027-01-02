# Options

[All pages of the reference](README.md)

The options of the plugin in `medusa-config.ts`, and the file storage that it needs. None is required, and a malformed one stops the server with a message that names it. Two have pages of their own: [`blocks`](blocks.md), with `disabledBlocks`, and [`contentTypes`](content-types.md).

## File storage

The [images](admin-api.md#images) that you upload are in Medusa's own file storage. Its default one is a folder on the server that a new production build empties, so a live store needs [another file provider](https://docs.medusajs.com/resources/infrastructure-modules/file), such as S3. Set it up before you upload the first image: the plugin does not move files, and the address of an image stays as it was stored.

## Languages

A page can be translated into the languages of your store, which you choose in Medusa under Settings → Store. Two options help with that. Neither is required, and a malformed one stops the server with a message that names it:

```ts
options: {
  defaultLocale: "en-US",
  extraLocales: [{ code: "lv-LV", name: "Latvian (Latvia)" }],
}
```

- **`defaultLocale`** is the language that you write the original texts in. The Store API names the original with it in `alternates`, for your language switcher and `hreflang` tags.
- **`extraLocales`** adds languages that Medusa's own list does not have, such as Latvian and Estonian. The plugin adds them when the server starts, and you then choose them like any other. A language that is in the list already keeps its name, and taking one out of the option does not remove it from Medusa.

## Storefronts

A storefront can show a draft before it is published, beside the form in [the editor](admin.md#the-editor). It gets the draft with [a short-lived token](preview.md#preview-a-draft), and needs [a preview page](preview.md#the-preview-page) for that. Name each storefront that has one. The option also says where [published pages](admin.md#the-storefront-section) can be opened: a homepage at the storefront's `url`, any other page at `url` and [`paths.page`](#paths), a product at `url` and `product_path`, and a collection or a category at `url` and [its path](#paths). Without this option there is no preview and no link to a published page or a product, and everything else works:

```ts
options: {
  storefronts: [
    {
      name: "Baltic Linen",
      url: "https://balticlinen.example/lv",
      sales_channel_ids: ["sc_01…"],
      preview_path: "/preview",
      product_path: "/products/:handle",
    },
  ],
}
```

- **`name`** is what editors choose it by.
- **`url`** is where the storefront's pages begin. It starts with `https://` or `http://` and can have a path, such as a country code, but no query, hash or login. A slash at its end is dropped.
- **`sales_channel_ids`** are the channels that the storefront shows, the same as those of its publishable key. Leave it out when it shows all of them.
- **`preview_path`** is where its preview page is, below `url`. It is `/preview` when you leave it out.
- **`product_path`** is where its page of a product is, below `url`, with `:handle` in the place of the product's handle. No other placeholder is allowed, such as `:country` or `[country]`. It is [`paths.product`](#paths) when you leave it out.

A malformed or misspelt key stops the server with a message that names it.

The editor shows the storefront in a frame that cannot replace the admin, send forms or open windows. This protects the admin only from a storefront with another origin, which is its scheme, host and port together. A storefront on the admin's own origin can reach the admin, so name one there only if you trust its code as much as the admin's.

## Paths

A link can lead to a page, a post or a category of [the blog](admin.md#the-blog), an entry of [your store's own types](content-types.md#your-own-content-types), a product, a collection or a category instead of an address. The Store API returns where that is now, so a link follows a page to its new address. Say where your storefront has each of them, if it is not where these defaults say:

```ts
options: {
  paths: {
    page: "/:slug",
    post: "/blog/:slug",
    post_category: "/blog/categories/:slug",
    product: "/products/:handle",
    collection: "/collections/:handle",
    category: "/categories/:handle",
  },
}
```

Each starts with one slash and has its placeholder at least once, and no other one, such as `:country`: your storefront adds what is in front of every address. Leave out those that are right. A page that is the homepage is always at `/`. A [content type of your own](content-types.md#your-own-content-types) has its path in its definition.

## Menus

A storefront has a menu in each of its places. Without the option `menus` these are `header` and `footer`; with it, they are what you list:

```ts
menus: [
  { role: "header", name: "Header" },
  { role: "help", name: "Help pages" },
],
```

`role` is what the storefront asks for: up to 50 lower-case letters, digits, `-` and `_`, starting with a letter. `name` is what an editor sees. When you take a place out, its menus stay and are still served until someone deletes them, but no new one can be made.

## Emails about form messages

Every message from a [Contact form](store-api.md#post-storecontentformsentry_idblock_id) is stored. To get an email about each one too, name an address:

```ts
options: {
  forms: { notifications: { to: "hello@balticlinen.example" } },
}
```

Medusa needs [a notification provider](https://docs.medusajs.com/resources/infrastructure-modules/notification) for the channel `email`, such as SendGrid. Without one, or when it fails, the message is still stored, and the server's log says that no email was sent. It does not repeat the provider's own error, which can quote the message.

- **The email has the whole message,** in English around the visitor's words. The provider gets a finished subject, text and HTML as the notification's `content`. Medusa itself keeps only ids and the page's title of it, so nothing of a message stays in Medusa when you delete it. The email in your mailbox does.
- **`template`** is for a provider that cannot do without the name of a template. It is `storefront-studio-form-message` when you leave it out. The template gets `form_message_id`, `entry_id`, `entry_title`, `locale` and `sales_channel_id`, and not the message.

Until 0.4.0, this was an option of its own, `formNotifications: { to, template }`. That name still works. With both names, the server stops with a message.

Each message sends an email, so [the limit of a form](#the-limit-of-a-form) is also one for the mailbox.

For anything else, such as an address for each sales channel, leave `notifications` out and write a subscriber for [the event](events-and-workflows.md#when-a-message-arrives).

## The limit of a form

Each Contact form takes at most 60 messages in an hour, whoever sends them. Another number suits a shop that gets more, and `0` is for no limit:

```ts
options: {
  forms: { maxPerHour: 200 },
}
```

Over the limit, a message is refused and not stored, [the route](store-api.md#post-storecontentformsentry_idblock_id) answers with a `429`, and the server's log says so. The hour is always the last 60 minutes, and a message that an admin deletes does not count any more.

The limit protects your database and your mailbox. It does not tell one visitor from another, so a script can use it up and keep real visitors out for that time. A limit for each visitor's address belongs in front of your server, in a proxy or your hosting service. A captcha goes into [a check of your own](events-and-workflows.md#check-a-form-message-before-it-is-stored).

## How long messages are kept

Form messages are personal data, and stay until someone deletes them. To have the old ones deleted by themselves, say after how many days:

```ts
options: {
  forms: { keepDays: 365 },
}
```

**This is permanent, and holds for the messages that you have already:** the first run deletes all that are older. A scheduled job of Medusa does it once a day, at 3:00 in the time of the server, which has to run then in [the worker mode](https://docs.medusajs.com/learn/production/worker-mode) `shared`, which is the default, or `worker`. What a run misses, the next one deletes. Above the list, the admin says how long messages are kept. An email that you got about a message stays in your mailbox.

## Newer versions

[Site settings](admin.md#site-settings) says whether npm has a newer version of the plugin. For that, your server asks `registry.npmjs.org` when someone opens that screen, at most once a day, or again after a restart. Each server process asks for itself. It sends the name of the package and nothing about your store. To switch that off:

```ts
options: { updateCheck: false }
```

The screen then has only the installed version and the changelog. When npm does not answer, it has what npm said last, if anything.
