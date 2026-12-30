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

### D18 — Publish 0.1.0

The check of the live preview on real hosting that [D17](D17.decisions.md) owed passed on 2026-12-30 (3 of 3 tests, the storefront on Vercel), after three repairs to the check itself. What is left: the owner publishes both packages on npm and makes the repository public, by [the steps of a release](../releasing.md).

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
