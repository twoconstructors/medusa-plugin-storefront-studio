# Read content in a storefront

[All pages of the reference](README.md)

The routes of the Store API need the publishable API key, in the header `x-publishable-api-key`, as Medusa's other store routes do. They return published content only. A change to a draft is not visible until it is published. The one exception is [the preview](preview.md#preview-a-draft), which needs a token as well.

Every answer depends on the publishable key, on `sales_channel_id` and on the language. The key, and a language that comes from a header, are not in the address, so a shared cache, such as a CDN, has to tell answers apart by the headers `x-publishable-api-key` and `x-medusa-locale` too, or one storefront could get the content of another.

## Sales channels

A page is in all sales channels or in chosen ones, and a storefront gets only the pages of its publishable key's channels. Two pages can have the same address when they share no channel, so each storefront can have its own `/about-us`.

A key with one channel needs nothing more. With several, add `?sales_channel_id=sc_01…` to a request to get the answer for one of them. Without it:

- the list has the pages of all the key's channels, each once;
- an address that leads to more than one page gets a `400` with `code: "sales_channel_required"`;
- the homepage is the default one, and so are the site settings.

A key without a sales channel gets a `400`, and so does a channel that is not one of the key's. No answer has a channel's id.

## The language of an answer

Name the language as for Medusa's products: with `?locale=de-DE`, or with the header `x-medusa-locale`. The parameter comes first. Without either, the answer is in the original language. Use the parameter when anything between the storefront and Medusa caches answers by their address, such as a CDN: with the header alone, the address is the same in every language, and visitors could get the wrong one.

- **What is not translated is in the original,** text by text. So a page is there in every language of your store, also in one that you add later, unless an editor switched the language off for it.
- **A page has one address in each language:** its own there, or else the original's. Only that one works. When the German address is `ueber-uns`, then `about-us` gives a `404` with `?locale=de-DE`, and `ueber-uns` gives a `404` without it. Use `alternates` to link from one language to another.
- **A page that is off in the language** gives a `404`, and is neither in the list nor in its `count`. Only `GET /store/content/home`, `GET /store/content/settings` and `GET /store/content/menus/:role` never disappear for a language: they answer in the original then, with `locale: null`.
- **A language that the store does not have** gives the original, with `locale: null`, and so does the one in `defaultLocale`. The store's languages are read for each request, so a language that you remove in Medusa is gone at once. Its translations stay, and are back when you add it again.

Adding or removing a language of the store sends no event of this plugin, so refresh your storefront's pages yourself after it.

## `GET /store/content/entries/:type/:slug`

One entry with its blocks, in the order of the page. The types with addresses are `page`, [`post` and `post_category`](#the-fields-of-the-blog), and [your store's own](content-types.md#your-own-content-types); [the description of a product](#get-storecontentproductsproduct_id), [the content of a collection or a category](#get-storecontentcollectionscollection_id-and-categoriescategory_id) and [the site settings](#get-storecontentsettings) have routes of their own. With `/page/ueber-uns?locale=de-DE`:

```json
{
  "entry": {
    "id": "sfentry_01…",
    "type": "page",
    "product_id": null,
    "collection_id": null,
    "category_id": null,
    "locale": "de-DE",
    "title": "Über uns",
    "slug": "ueber-uns",
    "alternates": [
      { "locale": "en-US", "slug": "about-us" },
      { "locale": "de-DE", "slug": "ueber-uns" }
    ],
    "published_at": "2026-12-22T10:00:00.000Z",
    "is_homepage": false,
    "fields": {
      "seo_title": "",
      "seo_description": "",
      "seo_image": null,
      "hide_from_search": false
    },
    "blocks": [
      {
        "id": "sfhero_01…",
        "type": "hero",
        "fields": {
          "heading": "Hallo",
          "text": "",
          "image": {
            "url": "https://files.example.com/….jpg",
            "alt": "Leinen",
            "width": 1600,
            "height": 900
          },
          "button_label": "Kontakt",
          "button_link": { "url": "/kontakt" }
        }
      },
      {
        "id": "sfrich_01…",
        "type": "rich_text",
        "fields": {
          "content": {
            "type": "doc",
            "content": [
              {
                "type": "paragraph",
                "content": [{ "type": "text", "text": "Seit 1990." }]
              }
            ]
          }
        }
      }
    ]
  }
}
```

- **`product_id`, `collection_id` and `category_id`** name the product, the collection or the category of Medusa that an entry is for. All three are `null` for a page.
- **`locale`** is the language of the answer, or `null` for the original. It is the language that you asked for also when some texts, or all of them, are not translated.
- **`alternates`** has the page's address in every language that it is live in, for a language switcher and `hreflang` tags. The original comes first. Its `locale` is your `defaultLocale`, or `null` when you did not set that option.
- **`slug` is the page's whole address** in the language of the answer, without the leading slash. It can have several parts, such as `about/team`, which says nothing about a page at `about`. So do not build a storefront route that takes only one part: in Next.js, use `[...slug]` and join the parts with `/`. Pass the slug through `encodeURIComponent` when you put it in the request's address, which makes `about%2Fteam` of it.
- **`published_at`** is when the version that is live was published, so it changes with every publish.
- **`is_homepage`** is `true` for the page that `GET /store/content/home` returns to the same key and `sales_channel_id`. A homepage keeps an address of its own, so use this to send visitors from there to `/`.
- **A link** is `{ "url": "…" }`, or `null` when there is none. The address starts with `https://`, `http://`, a single `/`, `mailto:` or `tel:`. A link to a page or another entry, a product, a collection or a category gives its address of now, in the language that you asked for and by [the option `paths`](options.md#paths) or the `path` of the type, such as `/products/shirt`. It is `null` while your visitors cannot see what it leads to: a page, another entry or a product that is not published, is off in the language or is in none of the request's channels, or a category that is not active or is internal, or is below one like that. A link of a language's own is then the original's instead. Put what your storefront has in front of every address, such as a language, before each `url` that starts with `/`.
- **Rich text** is a [Tiptap](https://tiptap.dev) JSON document, or `null` when it is empty. It has only paragraphs, headings of level 2 and 3, bulleted and numbered lists, line breaks, bold, italic and links.
- **An empty text** is `""`.
- **An image** is `{ "url": "…", "alt": "…", "width": 1600, "height": 900 }`, or `null` when there is none, also when it was deleted. A language can have another image than the original. `alt` is in the language of the answer, or else in the original, and can be `""`. `width` and `height` are in pixels, and both `null` for an SVG that does not state them. A page's `seo_image` is for a link to the page that someone shares.
- **A date** is a day without a time and a time zone, such as `"2027-01-31"`, or `null`. Read and show it in one time zone, such as UTC, or some visitors see the day before.
- **A choice** is one of its options, such as `"left"`, and never empty. It is the same in every language.
- **A number** is a whole one, and never empty.
- **Products** are `[{ "id": "prod_…" }]` in the order to show them, or `[]`, and a collection is `{ "id": "pcol_…" }` or `null`. The plugin gives only the ids. Load the rest from Medusa's own routes, such as `GET /store/products?id[]=…&limit=100`, which know your prices and your stock. Send the `limit`: without it, Medusa returns only 50, and the others would look as if they were deleted. Medusa leaves out a product that was deleted, that is a draft or that is not in the key's sales channels, so there can be fewer than there are ids.
- **A list** has its items in order, as `[{ "id": "…", "fields": { … } }]`, and is `[]` when it is empty. An item has its `id` in every language, and keeps it when it is moved. Its fields have the forms above.
- **A block that is limited to other languages** is left out, with the items of its list.
- **New keys can appear** in an entry, a block, an item, a link, an image or a product. Ignore those you do not know, and skip a block whose `type` you have no component for.

### The fields of the blog

A `post` has these `fields` beside its `blocks`:

```json
{
  "excerpt": "What the harvest looked like this year.",
  "cover": {
    "url": "https://files.example.com/….jpg",
    "alt": "A field of flax",
    "width": 1600,
    "height": 900
  },
  "author": "Anna",
  "date": "2027-01-31",
  "categories": [
    {
      "id": "sfentry_01…",
      "title": "News",
      "slug": "news",
      "url": "/blog/categories/news"
    }
  ],
  "seo_title": "",
  "seo_description": "",
  "seo_image": null,
  "hide_from_search": false
}
```

A `post_category` has a `description` and the same four fields for search engines, and its `blocks` are always `[]`.

- **`date`** is the day of the post for its readers, which is not `published_at`. It is `null` only in [a preview](preview.md#preview-a-draft), while the draft has none.
- **`categories`** are in the order of the draft and in the language of the answer. One that your visitors cannot see is left out: a category that is deleted, not published, off in the language or in none of the request's channels. The `slug` is its whole address, and `url` follows [the option `paths`](options.md#paths).

### When there is nothing

A type that does not exist, an address that does not exist in the language, a page that is not published, one that is off in the language and one that is in none of the request's channels all give the same answer, `404`:

```json
{ "type": "not_found", "message": "There is no published content at this address." }
```

### The fields of each block

Those in bold are required to publish. Be ready for an empty one all the same, such as an image that was deleted without the plugin:

| `type` | `fields` |
| --- | --- |
| `hero` | **`heading`**, `text`, `image`, `button_label` and `button_link` |
| `product_grid` | `heading`, **`source`** (`"products"` or `"collection"`), **`products`** or **`collection`**, and **`limit`** |
| `image_with_text` | **`image`**, **`heading`**, **`text`**, **`image_side`** (`"left"` or `"right"` of the text), `button_label` and `button_link` |
| `rich_text` | **`content`**, a rich text |
| `faq` | `heading` and **`questions`**, a list whose items have **`question`** and **`answer`** |
| `contact_form` | **`heading`**, `intro` and **`success_message`**, the text to show after a message was sent |
| `call_to_action` | **`heading`**, `text`, **`button_label`** and **`button_link`** |

`text` and `answer` are plain, and can have line breaks. In the original, a button has both its label and its link, or neither. Check both all the same: a translation can have one of them alone, and a link can lead to something that visitors cannot see now.

A Product grid shows either chosen products or one collection. `source` says which, and the other one is empty. `limit` is the most products to show, from 1 to 100. `products` has all that were chosen, up to 100, so leave out what Medusa does not return before you cut at `limit`. [`apps/storefront`](../../apps/storefront/lib/products.ts) has an example.

## `GET /store/content/redirects`

Where a visitor goes on who opened an address at which your storefront has nothing. Ask it before you show a `404` of any kind, also for a product, in the language of the visitor. `path` is the whole address, encoded as one parameter: `/store/content/redirects?path=%2Fshop%2Ftowel.html%3Fid%3D12`.

```json
{ "redirect": { "url": "/products/towel", "is_typed": false } }
```

It looks for these, in this order:

1. **An entry that is live at the address,** of the type that [the option `paths`](options.md#paths) has there: a post, and not a page, at `/blog/care`. Then there is no redirect, and the answer is the `404`.
2. **[A redirect that was typed](admin-api.md#redirects).** One whose target visitors cannot reach now does not count.
3. **An entry that had the address before,** as the next route has it, of any type.

- **`url`** is made as that of [a link](#get-storecontententriestypeslug), or is the address that was typed for the redirect, which can also lead to another website.
- **`is_typed`** is `true` for a typed `url`, which is meant as it is. When your addresses have a language, put it before the others only, and before a typed one when you asked without the language.
- **An old address can have a language too,** such as `/de/alt.html`. When yours begin with one, ask first with the whole address and then without the language, as [`apps/storefront`](../../apps/storefront/lib/moved.ts) does. Follow the way before you send a visitor on, as it does too: the plugin refuses circles, but does not know your languages, so one from `/kontakt` to `/de/kontakt` could come back to itself.
- **The answer is the same `404`** as above when there is nothing, and a `400` without a `path`.

Use a permanent redirect, such as `308`, but do not let browsers keep it: a page can be at the address one day.

## `GET /store/content/redirects/:type/:slug`

Where the page is now that had this address before. Ask it after a `404` for a page, in the same language, and send the visitor there. With `/page/about`, for a page that is at `/about-us` now:

```json
{ "redirect": { "url": "/about-us" } }
```

- **`url`** is made as that of [a link](#get-storecontententriestypeslug): by [the option `paths`](options.md#paths), `/` for the homepage, and without what your storefront has in front of every address, such as a language.
- **Every address counts that the page had while it was published,** and leads straight to the current one. An old address of the original counts in every language, and one of a language only there.
- **The answer is the same `404`** as above when no page had the address, when the page that had it is offline, off in the language or in none of the request's channels, and when another page is at the address now. Of two pages that both had it, the one that left it last counts.

Use a permanent redirect, such as `308`, but do not let browsers keep it: a page can go back to an old address. In Next.js, `permanentRedirect` in a page that is made for each request does so, as [`apps/storefront`](../../apps/storefront/components/live-page.tsx) has it.

## `GET /store/content/home`

The homepage, as `{ "entry": … }` in the form above. It is the sales channel's own homepage, or the default one when the channel has none. When there is neither, the answer is the same `404`. A homepage that is off in the language is returned in the original, with `locale: null`.

It is also `404` while the homepage is offline, even when that is the channel's own and there is a default. This is rare, because a homepage cannot be unpublished. It can happen when a publish of the page fails in a later step, such as one of your own workflow's, and another page has taken its old address in the meantime: the page cannot go back there and ends up offline. Publish it again, with a free address, or choose another homepage.

## `GET /store/content/products/:product_id`

The rich description of a product, with its blocks, as `{ "entry": … }` in the form above. Ask with the id that Medusa's own Store API has for the product:

```json
{
  "entry": {
    "id": "sfentry_01…",
    "type": "product",
    "product_id": "prod_01…",
    "collection_id": null,
    "category_id": null,
    "locale": null,
    "title": "",
    "slug": "",
    "alternates": [
      { "locale": "en-US", "slug": "" },
      { "locale": "de-DE", "slug": "" }
    ],
    "published_at": "2026-12-28T10:00:00.000Z",
    "is_homepage": false,
    "fields": {
      "description": {
        "type": "doc",
        "content": [
          {
            "type": "paragraph",
            "content": [{ "type": "text", "text": "Soft linen." }]
          }
        ]
      }
    },
    "blocks": []
  }
}
```

- **`fields.description`** is a rich text. `blocks` can be empty.
- **`title` and `slug`** are always `""`, also in `alternates`, which only says in which languages the description is live. The product's name and address are Medusa's.
- **Visitors see it when they can see the product.** The product has to be published, and in one of the request's sales channels. Medusa is asked on each request, so a change of either shows or hides the description at once.
- **A `404` means: show Medusa's own `description`.** It is the same answer whether there is no description, it is not published or it is off in the language, or the product cannot be seen.

When you cache the answer, refresh it after Medusa's own product events too. A product that is unpublished or leaves a sales channel sends no event of this plugin.

## `GET /store/content/collections/:collection_id` and `/categories/:category_id`

The content of a collection or a product category, for the page that lists its products, as `{ "entry": … }` in the form of [a product's](#get-storecontentproductsproduct_id). Its `type` is `collection` or `category`, and `collection_id` or `category_id` names it. What is different:

- **`fields.description` can be `null`,** because blocks alone are enough, such as a banner. Show Medusa's own `description` of a category then. A collection has none.
- **Everybody can see a collection,** with every publishable key, because Medusa gives it no status and no sales channels.
- **Visitors see the content of a category** while the category and all above it are active and not internal. Medusa's own route returns a category below a hidden one, but this one gives a `404` for it. Medusa is asked on each request.
- **A `404` means: show the page without it,** as you would without this plugin.

Load the products yourself, with `GET /store/products?collection_id[]=…` or `?category_id[]=…`. When you cache the answer, refresh it after Medusa's own events of categories too.

## `GET /store/content/settings`

What every page of the storefront shares, as `{ "entry": … }` in the form above:

```json
{
  "entry": {
    "id": "sfentry_01…",
    "type": "settings",
    "product_id": null,
    "locale": null,
    "title": "",
    "slug": "",
    "alternates": [
      { "locale": "en-US", "slug": "" },
      { "locale": "de-DE", "slug": "" }
    ],
    "published_at": "2026-12-29T10:00:00.000Z",
    "is_homepage": false,
    "fields": {
      "site_name": "Linen & Co",
      "logo": {
        "url": "https://files.example.com/….svg",
        "alt": "Linen & Co",
        "width": 160,
        "height": 40
      },
      "footer_text": "Linen since 1990.",
      "email": "hello@example.com",
      "phone": "",
      "announcement": "Free shipping this week",
      "social_links": [
        {
          "id": "sfsocial_01…",
          "fields": {
            "network": "instagram",
            "link": { "url": "https://instagram.com/example" }
          }
        }
      ],
      "seo_title": "",
      "seo_description": "",
      "seo_image": null
    },
    "blocks": []
  }
}
```

- **Which settings:** those of the sales channel, once they are published, or else the default ones. The two are never mixed: a field that is empty in the channel's own is empty in the answer. A key with several channels gets the default ones, unless it names a channel in `sales_channel_id`. When none are published, the answer is the usual `404`, so have a name to show without them.
- **`title`, `slug` and `blocks`** are always empty, also `slug` in `alternates`, which only says in which languages the settings are live.
- **Languages** work as on a page, field by field, but settings that are off in a language are still returned, in the original with `locale: null`.
- **`site_name`** is required to publish, and so is the `link` of each social link. Every other field can be empty. `footer_text` is plain, and can have line breaks.
- **`social_links`** are in the order to show them. `network` is `instagram`, `facebook`, `tiktok`, `youtube`, `x`, `linkedin`, `pinterest` or `other`. Later versions can add more, so show one that you do not know as `other`. `link` can be another one in a language, and is `null` when it was broken without the plugin: leave such an item out.
- **`seo_title`, `seo_description` and `seo_image`** are for pages that have none of their own. The answer for a page never has them: put them in yourself. A page without `seo_title` shows its own title before this one.

When you cache the answer, refresh everything that shows settings after each [event of an entry](events-and-workflows.md#react-to-changes) with the `type` `settings`, and after one [of an image](events-and-workflows.md#when-an-image-changes) that has such an entry in `entries`. Neither says for which channel they are.

## `GET /store/content/menus/:role`

The menu of one [place](options.md#menus), such as `/store/content/menus/header`, ready to show:

```json
{
  "menu": {
    "id": "sfentry_01…",
    "role": "header",
    "locale": null,
    "published_at": "2026-12-29T10:00:00.000Z",
    "items": [
      {
        "id": "sfmenuitem_01…",
        "label": "Shop",
        "link": null,
        "children": [
          {
            "id": "sfmenuitem_01…",
            "label": "Shirts",
            "link": { "url": "/collections/shirts" },
            "children": []
          }
        ]
      }
    ]
  }
}
```

- **Items** have up to three levels, and are in the order to show them. `label` is never empty: an item without one of its own has the name of what it leads to, in the language of the menu. A language that has a typed address for such an item keeps the name of what the original leads to, and does not have the item while nobody can see that: give the item a label there.
- **`link`** is [a link as everywhere](#get-storecontententriestypeslug), or `null` for a heading, which can have an empty `children`. An item that leads to something that your visitors cannot see now is left out, with everything below it.
- **Which menu:** the one of the sales channel, once it is published, or else the default one, as for [settings](#get-storecontentsettings). When there is none, also for a place that you do not have, the answer is the usual `404`.
- **Languages** work as for settings: a menu that is off in a language is returned in the original, with `locale: null`. Its links lead to the language that you asked for all the same.

When you cache the answer, refresh it after every [event of an entry](events-and-workflows.md#react-to-changes), because a page in it can have moved or be gone, and after Medusa's own events of products, collections and categories.

## `GET /store/content/entries/:type`

The published entries of a type, for sitemaps and static builds. They have the form above, without `blocks`, but with the lists in their fields. The last published comes first, and posts are [in the order of their date](#a-list-of-posts).

```json
{ "entries": [], "count": 0, "offset": 0, "limit": 20 }
```

`limit` is 20 unless you give another, and at most 100. Use `offset` to get the next page. `count` is the number of entries on all pages. A publish, an unpublish or a delete between two requests moves the entries, so one can appear twice or be missed. An unknown type gives the same `404`, and so do `product`, `collection`, `category`, `settings` and `menu`, which have [routes](#get-storecontentproductsproduct_id) [of their](#get-storecontentsettings) [own](#get-storecontentmenusrole).

The list includes pages that are hidden from search engines. Leave those with `fields.hide_from_search` out of a sitemap. Without a `locale`, it has every page, with its address in each language in `alternates`, so a sitemap needs no requests for the other languages. With a `locale`, it has the pages that are on in that language.

### A list of posts

`GET /store/content/entries/post` has the newest `date` first, and posts of the same day by when they were created, the last one first. A date in the future does not hide a post.

`category` finds the posts of one category, by its address in the language that you ask for: `/store/content/entries/post?category=neuigkeiten&locale=de-DE`. When there is no such category for your visitors, the answer is the `404` of an address, and a category without posts has an empty list. With another type than `post`, `category` gets a `400`.

## `POST /store/content/forms/:entry_id/:block_id`

Sends what a visitor wrote in a Contact form. `:entry_id` is the `id` of the page, or of what describes a product, a collection or a category, and `:block_id` that of the block:

```json
{
  "name": "Ilze Kalniņa",
  "email": "ilze@example.com",
  "message": "Do you still make the striped cushion?",
  "website": ""
}
```

All three texts are required. A `name` can have 200 characters, an `email` 254 and a `message` 5000. The answer is `{ "success": true }`: show the block's `success_message` then.

- **`website` is a trap for bots.** Add a field with this name that people do not see and cannot reach with the keyboard, and send what is in it. When it is filled in, the answer is the same, but the message is dropped, and the server's log says so without its texts. It stops simple bots only.
- **A form that is at [its limit](options.md#the-limit-of-a-form)** answers with a `429` with `code: "too_many_messages"`, and the message is not stored. Ask the visitor to try again later, and keep what they wrote.
- **When a field is wrong,** the answer is a `400` with `code: "invalid_form"` and all that is wrong as `errors`, each with the field as its `path`, a `code` and a `message` in English. The codes are `required`, `too_long`, `invalid_email`, `invalid_type`, `invalid_text` for characters that cannot be saved, and `unknown_field`. Translate them by their code.
- **`additional_data`** is optional, and goes to [a check of your own](events-and-workflows.md#check-a-form-message-before-it-is-stored), such as the token of a captcha. It is not stored. When your check refuses the message, the answer has the `type` and the `message` of its error, and by default the status `400`.
- **The form has to be one that the visitor can see:** the page is published and in one of the request's channels, and the block is shown in the language. Anything else gives the usual `404`, so a form in [a preview](preview.md#preview-a-draft) cannot be sent.
- **Send `locale` in the same way** as for the page, so that the message says in which language it was written, and `sales_channel_id` if you use it there. A key with several channels and no `sales_channel_id` leaves the channel of the message unknown, unless the page is in only one of them.

A message is personal data. It is stored with the page's title of that moment, and stays when the page is changed, taken offline or deleted.

[`apps/storefront`](../../apps/storefront/components/contact-form.tsx) has a form as an example. It sends the message by way of its server, says at each field what is wrong and when the form is at its limit, and cannot be sent in a preview.
