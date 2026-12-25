# 0008. Admin screens

- Status: accepted
- Date: 2026-12-23
- Supersedes: none

## Context

D4 adds the first screens, and every later deliverable of the Editing track adds more to them. Their addresses get bookmarked, their packages have to match the store's, and Medusa's admin offers a plugin fewer building blocks than it uses itself ([notes](../medusa-notes.md#admin)). What the screens share is therefore fixed once, before there are many.

## Decision

**One item in Medusa's menu.** The plugin adds "Storefront" and leaves the rest of Medusa's menu as it is. Its own menu is inside the page, to the left of the content, and a selector above the content where there is no room for a menu. It lists only the sections that exist. Amended 2026-12-23 (D4.2). On a phone, as drawn, the selector is a button that opens a sheet with the sections at the bottom of the screen. Amended 2026-12-26 (D8.8).

**Addresses.** Each section has its own under `/app/storefront`, such as `/app/storefront/pages`, and `/app/storefront` leads to the pages. Search, filters, sorting and the page of a list are in the address's query, so that a reload and going back keep them. Dialogs are not in the address. An entry's editor has one, the section's with the entry's id, or `create` for a new one until it is stored. It opens over the list and keeps the list's query, so that closing it gives the same list back. Its tabs are not in the address. Amended 2026-12-24 (D5.2). Neither is the language that it is translated into, so an editor always opens with the original. Amended 2026-12-25 (D7.3). An image of the library has an address in the same way, the section's with the image's id, and its drawer opens over the grid. Amended 2026-12-25 (D8.6). In the editor, the library is a dialog over the form, so its search, filters and page are not in the address and start anew each time. Amended 2026-12-25 (D8.7).

**Packages come from the store.** Medusa builds a plugin's screens without the packages that the dashboard shares, so that there is one React and one query cache. The plugin declares those that it imports as peer dependencies: `@medusajs/dashboard`, `@medusajs/js-sdk`, `@tanstack/react-query`, `react`, `react-dom`, `react-i18next` and `react-router-dom`, beside the ones it already has. A package that the dashboard does not share is a dependency of the plugin and the owner's decision. Tiptap, for rich text, is one: all of its packages have the same exact version. Amended 2026-12-24 (D5.4).

**Components.** Screens use `@medusajs/ui`, `@medusajs/icons` and what `@medusajs/dashboard/components` exports, never a file from inside the dashboard. The bar above a list is a small component of our own, the same for every list. The page editor was drawn before it was built, and its screens match the drawings, which are in the artifact [Storefront Studio screens](https://claude.ai/artifact/HPEPjJ4Tjkma6XvvsmRors). They hold except where a record, the [product spec](../product-spec.md) or a later deliverable says otherwise. Where a component of Medusa cannot look as drawn, such as an `Alert` or the header of a `FocusModal`, the editor has a small one of its own in Medusa's colours and sizes. Amended 2026-12-24 (D5.7). The media library follows its drawings in the same way. Amended 2026-12-25 (D8.5). So does the Pages list, with its menus, its dialogs and its look on a phone. There, a row ends in the button of its menu, where an arrow is drawn: the drawing has no other place for a page's actions. All of the rest of the row opens the page, as drawn. Amended 2026-12-26 (D8.8). As drawn, the editor names a language without its country, such as "German", unless the store would then have two with one name; the list has the names as Medusa gives them. Amended 2026-12-25 (D7.3). A Tailwind class is used only when Medusa's dashboard uses it too, because a store's build can skip the others; what has none is an inline style or in a stylesheet of the plugin. Amended 2026-12-23 (D4.2).

**Data.** Screens call the plugin's admin routes, and Medusa's own, through Medusa's JS SDK. They have no routes for themselves only: what a screen needs is added to the content API ([0005](0005-the-content-api.md)). A change that consists of several requests reports which of them succeeded. The SDK drops all of an error but its message, code and type. A change that needs more, such as the path of each problem, is sent by `postWithDetails` in `lib/sdk.ts`, to the same address and with the same login. Amended 2026-12-24 (D5.2). When the answer to a change is lost, the server may have made it. A screen then reads what is stored before it sends the change again, so that its own change does not look like someone else's, and it never repeats a create or a publish without asking: a second create makes two, and a publish that is repeated later could make live what nobody wants live any more. Amended 2026-12-24 (D5.5, D5.6). A file is sent by `postFile`, also in `lib/sdk.ts`, because neither the SDK nor `fetch` says how much of it is sent. When its answer is lost, the list is loaded again, and the drawer says that the image may be in it. Only the editor can send the file again. Amended 2026-12-25 (D8.5).

**Texts** are keys under `storefrontStudio` in the plugin's translation files, English for now. A message from the server is shown as it is only when there is no key for its `code`. The label of a type, a block or a field, and the description of a type or a block, come from the definition ([0004](0004-block-and-field-definitions.md)), because a store's own have no key here. Each is the default of a key under `storefrontStudio.definitions`, such as `content_types.page.fields.seo_title`, so the English file leaves these keys out and a file for another language can have them. Amended 2026-12-24 (D5.2).

**Actions that cannot be used** stay visible and disabled, with the reason, such as unpublishing a homepage. An action whose feature is not built yet is left out. The bar above the preview is empty while no storefront is set up, as it is drawn: the place below it says why. Amended 2026-12-25 (D6.3). While the editor is in a language, it leaves out what only the original has, and the form says that it is there: adding, moving, duplicating and removing blocks, and the address below the title of a page that was never published. Amended 2026-12-25 (D7.3). Under Settings, only the texts for search engines and the sharing image follow the language. The rest is the same whichever is chosen: the address in each language, a switch for each, and the sales channels. A problem with one of these does not change the language either. Amended 2026-12-25 (D7.4, D8.7). A text that was edited in Medusa has a choice in place of its field, but never while someone types in that field. One in a language that cannot be chosen, because the store has removed it, it is the original's own or the languages could not be loaded, has its choice above the form of the original: it stops a publish too, so it has to be reachable. Amended 2026-12-25 (D7.5). The drawer of an image has only the alt text in a language, as it is drawn, and does not say that its name, its use and "Delete" are in the original: the choice of the language is right above. Amended 2026-12-25 (D8.6). An image in the editor has a bin beside "Replace", which is not drawn: without it, an image could not be taken off a page. Amended 2026-12-25 (D8.7).

**Browser tests** use Playwright, a development dependency, against a production build of the test store with a database of its own. They are part of `slipway run gate`, and so of CI. Rules that the server enforces are tested through the API; the browser tests prove the screens.

## Consequences

- A new section adds a page, a menu item, texts and browser tests, and no layout of its own.
- A store whose dashboard packages are missing or too old is told when it installs the plugin, not when its admin breaks.
- `gate` takes longer and needs a Chromium download once on each machine.
- Other languages for the screens are files, not changes to code.
- An upgrade of Medusa can change exported dashboard components; the browser tests are what notices.

## Alternatives

- Replacing Medusa's menu: declined by the owner; there is no official way, and an update could break it.
- Leaving the shared packages undeclared and only documenting them: declined by the owner; a pnpm store could fail when it builds its admin.
- Browser tests in CI only: declined by the owner; the ship's own proof would not cover the screens.
- Medusa's public `DataTable` for lists: declined in the spec; it places the filter button differently from Medusa's Products and Orders.
- A route that sets a homepage for several channels at once: declined by the owner; it is one more public route to keep.

## Rules

- **Admin addresses.** Give each section its own address under `/app/storefront`, and keep a list's search, filters, sorting and page in the query, also while an entry's editor or an image is open over it. (with: 0005)
- **Admin packages.** Import from `@medusajs/ui`, `@medusajs/icons`, `@medusajs/dashboard/components` and the shared packages that are declared as peers, never from inside the dashboard. A package that the dashboard does not share is a dependency of the plugin and the owner's decision. Give all of Tiptap's packages the same exact version. Use a Tailwind class only if Medusa's dashboard uses it too, and inline styles or our own stylesheet for the rest.
- **Drawn screens.** Build the editor, the media library and the Pages list as they are drawn in the "Storefront Studio screens" artifact, except where a record, the spec or a later deliverable says otherwise. Use a component of our own only where Medusa's cannot look so.
- **Admin data.** Call routes through Medusa's JS SDK, or `postWithDetails` where a screen needs more of an error than its message and code, and `postFile` for a file. Add what a screen needs to the content API, not to a route of its own. (with: 0005)
- **Lost answers.** When the answer to a change is lost, read what is stored before sending it again, and never repeat a create or a publish without asking.
- **Admin texts.** Write every text of a screen as a key under `storefrontStudio`. Only a definition's label and description come from the definition, as the default of their key. (with: 0004)
- **Admin actions.** Show an action that cannot be used as disabled, with the reason; leave out one that is not built. In a language, leave out what only the original has, and say in the page editor's form that it is there. Settings is the same in every language, except the texts for search engines and the sharing image.
- **Browser tests.** Prove a screen with Playwright on a production build, as part of the gate.
