---
paths:
  - "CHANGELOG.md"
  - "docs/releasing.md"
  - "docs/reference/**"
  - "docs/guides/**"
  - "packages/*/README.md"
  - "packages/plugin/src/modules/storefront-studio/migrations/**"
  - "packages/*/package.json"
---

# Rules: Versions and publishing

The numbers at the end of a rule are its records in `docs/adr`. Open one when the line is not enough.

- **Versions.** Give both packages the same version and release them together. Both are a beta until `1.0.0`, and the READMEs and the developers' guide say so; the number has no `-beta`. Until then, raise the middle number for anything that breaks what a store writes against. (0017, 0005, 0010, 0012)
- **Public API.** What a store may build on is the list "Public API" in the plugin's README. Add what a store is meant to use to it, and treat a change of anything in it as one that can break a store. (0017)
- **Documents.** The plugin's README stays short: what the plugin is, the set-up, a row for each option and the public API. Everything else goes to the page of `docs/reference` that it belongs to. Write links in a README as relative ones; packing pins them to the release's tag. (0017)
- **Going back.** A migration raises the number in the last row of the table in the developers' guide, "Go back a version", with what its `down` deletes. (0017)
- **Changelog.** Write each change that a store notices under "Unreleased" in `CHANGELOG.md`, with what an update asks of a store in bold. (0017)
- **Publishing.** Never publish to npm or add a token for it; the owner does, by `docs/releasing.md`. (0017)
