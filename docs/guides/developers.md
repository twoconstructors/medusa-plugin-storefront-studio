# Guide for developers

From a Medusa store to one whose pages, menus, site settings and product descriptions are written in its admin. The guide goes in the order in which you do it. [The reference](../reference/README.md) has each option and route, and [the guide for editors](editors.md) is for the people who will write the content.

> **Beta.** Until version 1.0.0, any API can change between versions. What breaks is in [the changelog](../../CHANGELOG.md), and always comes with a new middle number, such as 0.5.0. npm does not install one by itself when your `package.json` has a range such as `^0.4.0`.

1. [Install the plugin](#1-install-the-plugin)
2. [Choose languages](#2-choose-languages)
3. [Show the content in your storefront](#3-show-the-content-in-your-storefront)
4. [Set up the live preview](#4-set-up-the-live-preview)
5. [Add blocks and content types of your own](#5-add-blocks-and-content-types-of-your-own)
6. [Go live](#6-go-live)
7. [Update](#7-update)
8. [Go back a version, or remove the plugin](#8-go-back-a-version-or-remove-the-plugin)
9. [When something does not work](#9-when-something-does-not-work)

## 1. Install the plugin

You need Medusa 2.23.0 or later and its PostgreSQL database. In the folder of your store's backend, the one with `medusa-config.ts`:

```sh
npm install medusa-plugin-storefront-studio
```

Add it to `medusa-config.ts`:

```ts
module.exports = defineConfig({
  // …
  plugins: [
    {
      resolve: "medusa-plugin-storefront-studio",
      options: {
        // The language that you write the originals in
        defaultLocale: "en-US",
      },
    },
  ],
})
```

**Before Medusa 2.25, build your store with `NODE_ENV=production`,** such as `NODE_ENV=production npx medusa build`. Otherwise the whole admin is built with the development version of React, which is slower and runs parts of each screen twice. Newer versions of Medusa do it by themselves. Of the older ones, 2.23.2 or later is the better choice: before it, the button that closes a drawer has no name for a screen reader.

Create its tables, and start the store:

```sh
npx medusa db:migrate
npx medusa develop
```

The admin has a new item, **Storefront**. Create a page there, publish it, and read it with your store's [publishable API key](https://docs.medusajs.com/resources/commerce-modules/sales-channel/publishable-api-keys):

```sh
curl -H "x-publishable-api-key: pk_…" \
  http://localhost:9000/store/content/entries/page/about-us
```

**Set the version of `@medusajs/ui` by hand.** Medusa's starter names one that can be older than what its own `@medusajs/dashboard` needs. `npm install` then fails in the folder of the production build, `.medusa/server`, with `ERESOLVE`, with or without this plugin. Ask which version it needs, and write that into your `package.json`:

```sh
npm view @medusajs/dashboard@2.25.8 dependencies.@medusajs/ui
```

Use the version of Medusa that your store has in place of `2.25.8`, and do it again when you update Medusa.

## 2. Choose languages

Skip this in a store with one language: the admin then shows nothing about translations.

- **Add the languages** in Medusa, under **Settings → Store**. A page can be translated into each of them, with an address of its own.
- **A language that Medusa does not list,** such as Latvian, goes into the option [`extraLocales`](../reference/options.md#languages). Restart the store, and choose it like any other.

Decide now what the language of the originals is, because `defaultLocale` tells your storefront and search engines which one that is.

## 3. Show the content in your storefront

The Store API returns content as data, and your storefront decides how it looks. Any framework can read it. There are three ways to begin:

- **With Next.js,** copy from [`apps/storefront`](../../apps/storefront), a small and complete example. [This table](../../packages/storefront/README.md#start-from-the-nextjs-example) says which files do what, and what to change in a storefront that you have already.
- **With another React framework,** install the React package and write a component for each block. Its [README](../../packages/storefront/README.md) has the types and an example of each part.

  ```sh
  npm install medusa-storefront-studio-react
  ```

- **Without React,** read [the routes](../reference/store-api.md#read-content-in-a-storefront) and render the blocks yourself.

| What | Route |
| --- | --- |
| The homepage | [`GET /store/content/home`](../reference/store-api.md#get-storecontenthome) |
| A page by its address | [`GET /store/content/entries/page/:slug`](../reference/store-api.md#get-storecontententriestypeslug) |
| Where a visitor goes on, after a `404` for any address | [`GET /store/content/redirects?path=…`](../reference/store-api.md#get-storecontentredirects) |
| All pages, for a sitemap | [`GET /store/content/entries/page`](../reference/store-api.md#get-storecontententriestype) |
| A post, or a category of posts | [`GET /store/content/entries/post/:slug`](../reference/store-api.md#the-fields-of-the-blog), and `post_category` in place of `post` |
| The posts of a blog, also of one category | [`GET /store/content/entries/post`](../reference/store-api.md#a-list-of-posts) |
| The rich description of a product | [`GET /store/content/products/:product_id`](../reference/store-api.md#get-storecontentproductsproduct_id) |
| The text and blocks of a collection or a category | [`GET /store/content/collections/:collection_id` and `/categories/:category_id`](../reference/store-api.md#get-storecontentcollectionscollection_id-and-categoriescategory_id) |
| A menu | [`GET /store/content/menus/:role`](../reference/store-api.md#get-storecontentmenusrole) |
| Name, logo, footer and contact details | [`GET /store/content/settings`](../reference/store-api.md#get-storecontentsettings) |
| A message from a contact form | [`POST /store/content/forms/:entry_id/:block_id`](../reference/store-api.md#post-storecontentformsentry_idblock_id) |

Things that are easy to miss:

- **Products are not in the answers.** A Product grid has only their ids, because prices and stock come from Medusa's own Store API, for the visitor's region.
- **A `404` is an ordinary answer.** It means that there is nothing to show: no homepage yet, no menu for the place, no rich description. Render the page without it.
- **An address can have slashes,** such as `about/team`. Use a route that takes several parts, such as `[...slug]` in Next.js, and encode the whole address as one part of the request: `about%2Fteam`.
- **When there is nothing at an address,** also of a product or an old shop, ask for the redirect before you show your `404`, and send the visitor there. This is what makes the section **Redirects** in the admin work. Nothing else does it for links on other websites.
- **Send the language** as `?locale=` or `x-medusa-locale` with each request. What is not translated comes in the original.
- **Tell the plugin your addresses** if they differ from `/:slug`, `/blog/:slug`, `/blog/categories/:slug`, `/products/:handle`, `/collections/:handle` and `/categories/:handle`, with the option [`paths`](../reference/options.md#paths). Links and menus lead there.
- **Name your menus** with the option [`menus`](../reference/options.md#menus) if your storefront has other places than a header and a footer.

## 4. Set up the live preview

Beside the form, the editor shows the draft on your real storefront. That needs two things:

1. **A preview page in the storefront.** The example for Next.js has one at `/preview`. In your own, follow [what the page has to do](../reference/preview.md#the-preview-page). Its three headers are not optional: they keep other sites from showing the page, and its token from leaking.
2. **The storefront's address in the plugin's options:**

   ```ts
   storefronts: [
     { name: "My shop", url: process.env.STOREFRONT_URL },
   ],
   ```

   [All keys](../reference/options.md#storefronts) are in the reference, also for several storefronts and for one whose pages begin below a country code.

Open a page with at least one block in the editor. When the place of the preview says that the storefront does not answer, look at [the last section](#9-when-something-does-not-work).

## 5. Add blocks and content types of your own

The plugin has seven blocks: Hero, Image with text, Product grid, Rich text, FAQ, Contact form and Call to action. For anything else, write a model and a definition, and the editor gets a form for it without any admin code. [The reference](../reference/blocks.md#your-own-blocks) makes a Testimonial step by step, and says how to change or retire a block that pages have already.

Mark the texts, images and links of a new model `translatable()` from the start, also in a store with one language: doing it later takes a script.

**Content that is not a page,** such as shop locations, events or recipes, can have a type of its own, with its own fields, list and address. It takes the same: a model, a migration and a definition. [The reference](../reference/content-types.md#your-own-content-types) makes shop locations, and the example store and storefront have them.

Blocks that your editors should not use are switched off with [`disabledBlocks`](../reference/blocks.md#switch-off-change-or-remove-a-block).

## 6. Go live

Go through this list before editors begin on the live store:

- [ ] **File storage is not Medusa's local one.** Its folder is emptied by a new production build, and the images with it. Set up [a file provider](https://docs.medusajs.com/resources/infrastructure-modules/file), such as S3, before the first upload: the plugin does not move files later.
- [ ] **Migrations run on each deploy,** with `npx medusa db:migrate`.
- [ ] **`@medusajs/ui`** has the version that Medusa's dashboard needs ([why](#1-install-the-plugin)).
- [ ] **Medusa has an event bus for production,** such as [Redis](https://docs.medusajs.com/resources/infrastructure-modules/event). The default one keeps events in memory, so a restart loses them.
- [ ] **`storefronts`** has the public `https://` address of your storefront, and the storefront knows the public address of the admin. In the example that is `MEDUSA_ADMIN_URL`.
- [ ] **The admin and the storefront have different origins.** A storefront on the admin's own origin could reach the admin from the preview.
- [ ] **The preview page sends its headers in production.** Look at them: `curl -I https://shop.example.com/preview`. A hosting service or a proxy that adds `X-Frame-Options` keeps the editor from showing the page.
- [ ] **The preview page loads no analytics** or other third-party scripts, because its address has the token.
- [ ] **The contact form has a limit for each visitor** in front of `/store/content/forms`, in your proxy or hosting service. The plugin takes [60 messages in an hour](../reference/options.md#the-limit-of-a-form) for each form, and a script can use those up.
- [ ] **Whoever can read the access logs of your storefront's host may see drafts.** The address of the preview page is in them, with its token. A token opens one draft for 15 minutes, so keep these logs to people who may see drafts, and do not send them on to other services.
- [ ] **Somebody reads the form messages:** in the admin, or [by email](../reference/options.md#emails-about-form-messages), which needs a notification provider. The messages are personal data: [`forms.keepDays`](../reference/options.md#how-long-messages-are-kept) deletes the old ones by itself.
- [ ] **The cache is dropped after a change,** if your storefront has one. [The example](../../packages/storefront/README.md#cached-pages) shows how, and [the events](../reference/events-and-workflows.md#react-to-changes) say what has changed.
- [ ] **You have a backup of the database,** and make one before each update.
- [ ] **There is a homepage,** published for all sales channels, and the site settings and menus are published too.

## 7. Update

Read [the changelog](../../CHANGELOG.md) first: what an update asks of your store is in bold. Make a backup of the database before an update with a new middle number: it is the only way back [without a loss](#8-go-back-a-version-or-remove-the-plugin). Before `1.0.0`, a new middle number, such as from `0.1.3` to `0.2.0`, can break something, and the last number never does. So `^0.1.0` in your `package.json` is safe.

```sh
npm install medusa-plugin-storefront-studio@latest
npx medusa db:migrate
```

Update `medusa-storefront-studio-react` in your storefront to the same version. The two are released together.

When you update Medusa, update all `@medusajs/*` packages at once.

## 8. Go back a version, or remove the plugin

Both lose content for good, so make a backup of the database first, and try the steps on a copy.

### Go back a version

**With a backup from before the update,** restore it, and install the earlier version of both packages. Everything in the store that is newer than the backup is lost, also orders.

**Without one,** or to keep the orders, take back the database changes of the later version. Do this while the later version is still installed, because only that one knows how:

1. Stop the server.
2. Run this command as often as the table says. Each run takes back one migration, the last one, and the log names it:

   ```sh
   npx medusa db:rollback storefrontStudio
   ```

3. Install the earlier version, of `medusa-storefront-studio-react` too, and change what it does not know in your code, by the last column of the table. An import that it does not have stops the server.
4. Build the store and start it. Do not run `db:migrate` before the earlier version is installed: it would make the changes again.

| From | To | Runs | What is deleted | What to change in your code |
| --- | --- | --- | --- | --- |
| 0.5.x | 0.4.x | 1 | Nothing | Code that calls the plugin's service itself needs the names of 0.4.x again, such as `listEntries` in place of `listAndCountEntries` |
| 0.4.x | 0.3.x | 1 | Nothing | Write `forms.notifications` as `formNotifications` again, or no email is sent. The limit of a form, `keepDays` and the hook for form messages do not exist |
| 0.3.x | 0.2.x | 3 | Typed redirects and schedules. The drafts stay, what is live stays live, and nothing takes it offline at its end. Also the live products of a `field.products()` in your own blocks and content types | Such a field needs its column again, `model.array()`. Add it, make a migration for your module and run it, and publish those pages again. Their drafts have the products. Take out `updateCheck`, and what uses `RedirectEvents` or the workflows for redirects and schedules |
| 0.2.x | 0.1.x | 4 | What posts, categories of the blog, collections and categories show, and the old addresses of pages | Take out `contentTypes` and every import of `medusa-plugin-storefront-studio/content-types`, also in your models |

**Before you go back to 0.1.x,** delete the posts, the categories of the blog, the content of collections and categories, and the entries of your own content types in the admin. That version has no screens for them, and after a later update they would be there without their live content. Give pages an address without slashes: 0.1.x refuses one such as `about/team` at the next publish.

To go back several versions, add up the rows. Pages, their drafts, history and translations stay, and so do menus, site settings, product descriptions, images and form messages.

When you update again later from 0.1.x, the old addresses are not found by themselves, because Medusa runs that script only once. Run it by hand after `db:migrate`, with `npx medusa exec ./node_modules/medusa-plugin-storefront-studio/.medusa/server/src/migration-scripts/storefront-studio-old-addresses.js`.

### Remove the plugin

Taking the plugin out of `medusa-config.ts` alone deletes nothing. The store runs without it, and its tables, translations and files stay. When you add it again, all content is back. To remove that too:

1. **Change your storefront first,** so that it works without the content: every route under `/store/content` is gone afterwards.
2. **Keep a list of the files,** if you want to delete the images. They are in your file storage, where the plugin leaves them: `select url, file_id from storefront_studio_image;`
3. **Delete the plugin's tables,** while it is still installed. Repeat `npx medusa db:rollback storefrontStudio` until it says "Nothing to revert", which takes 22 runs in 0.4.0. Do not drop the tables by hand: Medusa would still have the migrations as done, and not create the tables when you install the plugin again.
4. **Delete the tables of your own blocks and content types** in the same way, with the names of their modules, such as `npx medusa db:rollback blocks`.
5. **Take out of your code** the plugin in `medusa-config.ts`, those modules, and every file that imports from `medusa-plugin-storefront-studio`, such as subscribers and hooks. Then run `npm uninstall medusa-plugin-storefront-studio`, and build the store.
6. **Delete what is left in Medusa's own tables,** the translations and the notes that the plugin's scripts ran:

   ```sql
   delete from translation where reference like 'storefront_studio_%';
   delete from translation_settings where entity_type like 'storefront_studio_%';
   delete from script_migrations where script_name like 'storefront-studio-%';
   ```

   Those of your own blocks and content types have the names of their models, such as `testimonial`.

Two things stay, and do no harm: languages that [`extraLocales`](../reference/options.md#languages) added, and the four permissions `storefront_content` in a store with Medusa's roles.

## 9. When something does not work

| What you see | What to do |
| --- | --- |
| The server stops with a message about `medusa-plugin-storefront-studio` | An option is malformed or misspelt. The message names it |
| `ERESOLVE` in `npm install` | Read which package it names. For `@medusajs/ui`, [set its version](#1-install-the-plugin). For another package of Medusa, give all of them the same version |
| There is no **Storefront** in the admin | Build the admin again: stop and start `medusa develop`, or run `npx medusa build` |
| An error that a table `storefront_studio_…` does not exist | Run `npx medusa db:migrate` |
| A published page is a `404` in the storefront | Is the key's sales channel one of the page's? Is the page switched on in that language? Is the address the one in that language? For an address with a slash: does your route take several parts, and no other route, such as the one of products, come before it? |
| The preview says that the storefront does not answer | Open the preview's address in a tab. Does the storefront answer there? Is the admin's exact address in `frame-ancestors` and in `adminUrl`? Is there an `X-Frame-Options` header? The browser's console names what it blocked |
| The preview is empty where a block should be | The storefront has no component for this type of block |
| No preview for one page | The page has no blocks yet, or none of the `storefronts` has its sales channels |
| Images are gone after a deploy | The store still uses Medusa's local file storage ([file storage](../reference/options.md#file-storage)) |
| Visitors see an old text | The storefront's cache was not dropped. Look in Medusa's log for an error of your subscriber |
| No email about a form message | Medusa has no notification provider for the channel `email`, or it failed. The log says so, and the message is under **Form messages** |
