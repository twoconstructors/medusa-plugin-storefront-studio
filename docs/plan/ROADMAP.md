# Roadmap

The build plan: tracks, what each deliverable needs, the order, the candidates, and what blocks a stage. `/slipway:plan` writes it; `/slipway:scope` reads one entry when it cuts a plan; nothing else reads it.

## Tracks

- **Content core** (D1 to D3): the tables, workflows and APIs, without screens.
- **Editing** (D4 to D11): the Storefront section, the page editor, preview, translation, media and blocks.
- **Beyond pages** (D12 to D15): product descriptions, site settings, menus and the contact form.
- **Release** (D16 to D17): the storefront package, the guides and npm.

Rows are built in number order. What each delivers is described in the [product spec](../product-spec.md).

## Planned

<!-- One entry per planned row: "### D<n> — <title>", its one-line scope, what it needs, the records it will likely write or touch. -->

### D1 — Pages: draft, publish, read

The shared entry tables, the page type and the Hero and Rich text blocks: an admin API to save, publish, unpublish, restore, duplicate and delete a page, and a Store API route that serves the published one.

- Track: Content core
- Needs: nothing
- Records: entry tables and the draft snapshot; publishing; block definitions; the content API
- Note: It also creates the channel and language tables, so D2 and D3 add behaviour without reshaping them. Hero's image field exists from here; its picker comes with D8.

### D2 — Sales channels and homepage

Pages in all channels or chosen ones, slugs that may repeat between channels that no page shares, and a homepage per channel with a default, in the admin and Store APIs.

- Track: Content core
- Needs: D1
- Records: channels and placements

### D3 — Languages

Translations held in the draft and published with the page, a slug per language, field-by-field fallback, languages switched off per page, detection of edits made in Medusa's own screen, and the `extraLocales` and `defaultLocale` options.

- Track: Content core
- Needs: D1, D2
- Records: translations

### D4 — Storefront section and Pages list

The Storefront menu item with the plugin's own menu inside the page, and the Pages list with search, filters, sorting and row actions; the first browser tests run in CI.

- Track: Editing
- Needs: D2, D3
- Records: admin screens

### D5 — Page editor

The full-screen editor with its Content and Settings tabs for the original language: adding, moving and removing blocks, rich text, autosave, publishing, and a warning when someone else saved first.

- Track: Editing
- Needs: D4
- Records: none expected

### D6 — Live preview

The draft shown by the real storefront beside the editor: preview tokens and route, the Next.js test storefront, the first block renderer in the storefront package, and a check on real hosting.

- Track: Editing
- Needs: D5; a public host for the hosting check, from the owner
- Records: preview and its token; the storefront package

### D7 — Translating in the editor

A language switcher with the original beside each field, missing and out-of-date marks, "Still correct", the choice when a text was changed in Medusa, and the Translations column and filter in the Pages list.

- Track: Editing
- Needs: D3, D6
- Records: none expected

### D8 — Media library

Safe image uploads, the Media page, the image picker, translated alt text, where each image is used, and the rules for deleting one.

- Track: Editing
- Needs: D5, D7
- Records: the media library

### D9 — Remaining page blocks

Image with text, FAQ, Product grid and Call to action, with product and collection pickers and lists inside a block.

- Track: Editing
- Needs: D8
- Records: none expected

### D10 — Custom blocks

A store defines its own block with a model and a definition and no admin code (`defineBlock`, `blockColumns`), can switch a shipped block off, and sees blocks that no longer match their definition.

- Track: Editing
- Needs: D9
- Records: the custom block API

### D11 — Editor comfort

Drag and keyboard reordering, undo and redo, the summary before publishing, the History tab with preview and restore, and blocks limited to chosen languages.

- Track: Editing
- Needs: D7, D9
- Records: none expected

### D12 — Product descriptions

One rich description per product, edited from the product page or a list of all products, with preview, translations and versions, and removed with its product.

- Track: Beyond pages
- Needs: D6, D11
- Records: product descriptions

### D13 — Site settings

The settings form with drafts, translations and versions, a default set and a set per channel, and the Store API route.

- Track: Beyond pages
- Needs: D7, D8
- Records: none expected

### D14 — Navigation menus

The menu tree editor, a menu per role and channel, address patterns, hidden targets with their reasons, and the Store API route that returns a finished tree.

- Track: Beyond pages
- Needs: D7, D12
- Records: menus and address patterns

### D15 — Contact form

The Contact form block, validated and stored submissions, the Form messages page with deletion, an event and an optional notification, and a spam trap.

- Track: Beyond pages
- Needs: D9
- Records: form submissions

### D16 — Storefront package

The React package completed: a renderer and a Next.js example for every built-in block, types, and an example subscriber that refreshes cached pages.

- Track: Release
- Needs: D6, D10 to D15
- Records: none expected

### D17 — First release

Guides for developers and editors, accessibility checks, and the first npm release.

- Track: Release
- Needs: D1 to D16; the owner's decision to publish to npm
- Records: releases

## Candidates

Second release:

- Blog posts, post categories and the blog list; the category form's languages, channels, SEO fields and history are still to design
- Custom content types defined in code
- Content attached to Medusa's categories and collections
- Redirects from old slugs
- Nested pages: addresses with slashes, or a page tree with parents; after redirects

Later:

- Scheduled publishing
- Content in Medusa's store search
- Blocks nested inside other blocks
- Support for Medusa's own roles, never required
- A rate limit or captcha for forms, if the trap field is not enough before a public launch
