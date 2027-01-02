# medusa-plugin-storefront-studio

Content pages, a blog, navigation menus, rich product descriptions and site settings for a [Medusa](https://medusajs.com) store: drafts, publishing, history, translations with an address in each language, sales channels with a homepage each, and a Store API to read it all from a storefront. A store does not need a separate CMS beside it.

> **Beta.** Until version 1.0.0, any API can change between versions. What breaks is in [the changelog](../../CHANGELOG.md), and always comes with a new middle number, such as 0.5.0. npm does not install one by itself when your `package.json` has a range such as `^0.4.0`.

- **In Medusa's admin:** pages from seven kinds of blocks, posts, menus, redirects, product descriptions, the content of collections and categories, site settings, images and messages from visitors, with an editor that translates, schedules, publishes and shows a live preview on your storefront.
- **For your storefront:** a Store API that returns content as data, for any framework, and [React components](../storefront/README.md).
- **For your store's code:** blocks and content types of your own, events, workflows, and a check of your own before each publish.

## Where to read on

| To | Read |
| --- | --- |
| Go from a new store to a live one | [The guide for developers](../../docs/guides/developers.md) |
| Write pages, menus and translations | [The guide for editors](../../docs/guides/editors.md) |
| Look up one option, route, event or screen | [The reference](../../docs/reference/README.md) |
| Update | [The changelog](../../CHANGELOG.md), with what an update asks of you in bold |
| Go back a version, or take the plugin out | [The steps, and what is lost](../../docs/guides/developers.md#8-go-back-a-version-or-remove-the-plugin) |
| Report a security hole | [How to do that in private](../../SECURITY.md) |

## Set up

Install the plugin in your store's backend:

```sh
npm install medusa-plugin-storefront-studio
```

Add it to `medusa-config.ts`:

```ts
plugins: [
  { resolve: "medusa-plugin-storefront-studio", options: {} },
]
```

Create its tables:

```sh
npx medusa db:migrate
```

The admin then has a new item, **Storefront**. A live store also needs [a file storage](../../docs/reference/options.md#file-storage) other than Medusa's default one, before the first image is uploaded.

It needs Medusa 2.23.0 or later. Its admin screens share packages with Medusa's admin, so that both use the same copy: `@hookform/resolvers`, `@medusajs/dashboard`, `@medusajs/icons`, `@medusajs/js-sdk`, `@medusajs/ui`, `@tanstack/react-query`, `react`, `react-dom`, `react-hook-form`, `react-i18next`, `react-router-dom` and `zod`. When your package manager reports one of them as a missing peer dependency, add it to your store in the version that your `@medusajs/dashboard` has. npm does not report a second, newer copy, which it can install when there is no lockfile: `npm ls react-router-dom @tanstack/react-query react-hook-form` shows it, and the same step removes it.

## Options

None is required. A malformed one stops the server with a message that names it.

| Option | What it is for | Without it |
| --- | --- | --- |
| [`defaultLocale`](../../docs/reference/options.md#languages) | The language that you write the originals in | The Store API does not name it |
| [`extraLocales`](../../docs/reference/options.md#languages) | Languages that Medusa's list does not have, such as Latvian | Medusa's list |
| [`storefronts`](../../docs/reference/options.md#storefronts) | Where your storefronts are, for the live preview and links to published pages | No preview and no such links |
| [`paths`](../../docs/reference/options.md#paths) | Where your storefront has its pages, posts, products, collections and categories | `/:slug`, `/blog/:slug`, `/products/:handle` and so on |
| [`menus`](../../docs/reference/options.md#menus) | The places for menus in your storefront | `header` and `footer` |
| [`forms`](../../docs/reference/options.md#emails-about-form-messages) | Contact forms: `notifications` for emails, [`maxPerHour`](../../docs/reference/options.md#the-limit-of-a-form), and [`keepDays`](../../docs/reference/options.md#how-long-messages-are-kept) | No emails, 60 messages in an hour for each form, and messages stay |
| [`blocks`](../../docs/reference/blocks.md) | Blocks of your own | The plugin's seven |
| [`contentTypes`](../../docs/reference/content-types.md) | Content types of your own, such as shop locations | Pages and the blog |
| [`disabledBlocks`](../../docs/reference/blocks.md#switch-off-change-or-remove-a-block) | Blocks that editors cannot add any more | All can be added |
| [`updateCheck`](../../docs/reference/options.md#newer-versions) | `false` stops your server from asking npm for a newer version | It asks at most once a day |

## Public API

Build on these. Until version 1.0.0 they can change too, but only with a new middle number, and [the changelog](../../CHANGELOG.md) says how:

- **Three entry points:** `medusa-plugin-storefront-studio/blocks` for [your own blocks](../../docs/reference/blocks.md), `medusa-plugin-storefront-studio/content-types` for [your own content types](../../docs/reference/content-types.md), and `medusa-plugin-storefront-studio/workflows` for [the workflows](../../docs/reference/events-and-workflows.md#other-workflows), their [hooks](../../docs/reference/events-and-workflows.md#check-a-page-before-it-is-published) `validate`, and the names of the events: `EntryEvents`, `PlacementEvents`, `RedirectEvents`, `ImageEvents` and `FormEvents`.
- **[The events](../../docs/reference/events-and-workflows.md#react-to-changes)** and what they have.
- **The options** above, what [the template of an email](../../docs/reference/options.md#emails-about-form-messages) gets, the [Store API](../../docs/reference/store-api.md), the [admin API](../../docs/reference/admin-api.md), the messages of [the preview page](../../docs/reference/preview.md#the-preview-page), and [the permission](../../docs/reference/admin.md#roles-and-permissions) `storefront_content`.
- **The module's name,** `storefrontStudio`, to [read a form message](../../docs/reference/events-and-workflows.md#when-a-message-arrives) with `findFormMessage`. It is also the constant `STOREFRONT_STUDIO_MODULE` of `medusa-plugin-storefront-studio/modules/storefront-studio`, where nothing else is public.
- **What [`medusa-storefront-studio-react`](../storefront/README.md) exports.**

**Everything else is internal and can change in any version,** also where Node.js lets you import it: every other path of the package, the other methods of the module's service, the database tables, and the admin's screens and their styles. If you need something that is not in the list, [open an issue](https://github.com/twoconstructors/medusa-plugin-storefront-studio/issues).
