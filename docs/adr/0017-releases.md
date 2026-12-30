# 0017. Releases

- Status: accepted
- Date: 2026-12-30
- Supersedes: none

## Context

D17 makes the first release on npm. From then on, stores depend on the names of the packages, on what a version number promises, and on a changelog that says what an update asks of them. Nothing on npm can be taken back after a few days, so how a release is made is written down before the first one.

## Decision

**Two packages with one version.** `medusa-plugin-storefront-studio` and `medusa-storefront-studio-react` are released together, also when only one has changed, so that a store that has the same version of both has two that were tested together. The apps of this repository are never released.

**The first version is `0.1.0`.** Before `1.0.0`, a new middle number, such as `0.2.0`, can break something, and the last number never does. npm's `^0.1.0` takes only `0.1.x`, so no store gets a break by itself. `1.0.0` is the owner's decision.

**What a version promises** is what a store writes against: the plugin's options, `medusa-plugin-storefront-studio/blocks`, the Store API and the admin API, the events and hooks, the messages of the preview, and what the React package exports. What a store copies from `apps/storefront` is its own, and the admin's screens can change in any version.

**The changelog** has a section for each version, with what an update asks of a store in bold: a migration, a new peer dependency, a new setting. Work that is merged and not released is under "Unreleased".

**The owner publishes,** from a clean checkout of the default branch on which `slipway run gate` was green, with the steps in [the guide for a release](../releasing.md). Nobody and nothing else does: there is no token for npm in this repository or in CI. The commit gets the tag `v<version>`, beside Slipway's tag for the deliverable.

**The hosting check** is `pnpm test:hosting`: the live preview with the admin behind a public tunnel and the storefront on a real host. It needs the internet and accounts, so it is not in the gate. It is run before a release that changes the preview, the example storefront's headers or the version of Next.js.

## Consequences

- A store sees from the number alone whether it can update without reading.
- A release of one package makes an empty one of the other.
- The links in the READMEs lead into this repository, so they work on npm's pages only once it is public.

## Alternatives

- A version of its own for each package: declined, because a store would need a table of which go together.
- `1.0.0` at once: declined for now; no store has used the plugin yet, and what the first ones find may need a break.
- Publishing from CI: declined; CI runs only by hand, and the owner's own login is the safer one.

## Rules

- **Versions.** Give both packages the same version and release them together. Before `1.0.0`, raise the middle number for anything that breaks what a store writes against. (with: 0005, 0010, 0012)
- **Changelog.** Write each change that a store notices under "Unreleased" in `CHANGELOG.md`, with what an update asks of a store in bold.
- **Publishing.** Never publish to npm, add a token for it or make the repository public; the owner does, by `docs/releasing.md`.
- **Hosting check.** Run `pnpm test:hosting` before a release that changes the preview, the example storefront's headers or the version of Next.js, and keep it out of the gate. (with: 0009)
