# Roadmap

What comes next, in which order, and what can be built at the same time. What is done is in [SHIPPED.md](SHIPPED.md), and what each thing should do is in the [product spec](../product-spec.md).

## Fourth release, 0.4.0

D29 to D34 are built and in `development`. What is left is D35, and then the release itself, which the owner asks for.

- **D35. The Settings tab follows the chosen language:** it shows the address, "show in this language" and the texts for search engines of that language only. No migration. Its plan is `docs/plan/D35.md`.

Left out of what the audit before 0.3.0 suggested, and why:

- **Building the names of the tables from `TABLE_PREFIX`.** Released migrations fix these names, so the prefix cannot change.
- **One email for many form messages.** The limit of D29 caps them, and collecting them would delay each email.
- **A preview without the token in the frame's address (S4).** The guide for developers says what the token means for the host's logs. A page that fetches the draft in the browser does not fit a storefront that renders on its server, as the example does, and would not cover the preview in a tab of its own, where no editor can send a token ([0009](../adr/0009-live-preview.md)).
- **Splitting the long components of the admin (C1).** That happens when a deliverable next changes them, as the audit says.

## Later

- "Used on these pages" on a product, from the table of D28
- A page tree with parents, in place of typed addresses with slashes
- Content in Medusa's store search
- Blocks nested inside other blocks
- The admin in other languages, when a store's editors need one (U2 of the audit)
- A captcha for forms that the plugin brings itself, if the limit and the hook are not enough
- Anonymous usage telemetry that a store can switch off, and that respects Medusa's own `MEDUSA_DISABLE_TELEMETRY`
- A link "Using this in a store? Tell us" in the README
