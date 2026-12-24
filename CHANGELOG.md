# Changelog

## Unreleased

- Pages through the API: drafts with Hero and Rich text blocks, publishing, history, and reading live pages from the Store API (D1).
- Sales channels and homepage: a page can be in all sales channels or in chosen ones, a storefront gets only the pages of its own channels, and each channel can have its own homepage, set through the admin API and read at `/store/content/home` (D2).
- Languages: a page can be translated into the languages of the Medusa store, with an address of its own in each, and the Store API answers in the language of `?locale=` or `x-medusa-locale`, with the original for what is missing. Texts edited in Medusa's own translation screen are never overwritten unseen (D3).
- Storefront section in Medusa's admin: a list of all pages with search, filters and sorting, and with actions to duplicate, unpublish and delete a page and to choose the homepage of each sales channel. The admin's list of entries has filters, sorting and the keys `created_at` and `live`. **The plugin now has the packages that it shares with Medusa's admin as peer dependencies:** `@medusajs/dashboard`, `@medusajs/js-sdk`, `@tanstack/react-query`, `react`, `react-i18next` and `react-router-dom` are new ([setup](packages/plugin/README.md#set-up)) (D4).
- Page editor in Medusa's admin: create, change and publish a page with its blocks, address, sales channels and SEO fields, in the original language. The draft saves itself, a publish lists everything that is missing with a link to each field, and nobody overwrites what someone else saved. `GET /admin/content/definitions` describes the content types and blocks. **`react-dom` is a new peer dependency,** and Tiptap a new dependency of the plugin ([the editor](packages/plugin/README.md#the-editor)) (D5).
