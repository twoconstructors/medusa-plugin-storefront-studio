# 0017. Releases

- Status: accepted
- Date: 2026-12-30
- Amended: 2027-01-02, by [D38](../plan/D38.md): CI also runs by itself, each week and on a push to `main`. Publishing stays by hand
- Supersedes: none

## Context

D17 makes the first release on npm. From then on, stores depend on the names of the packages, on what a version number promises, and on a changelog that says what an update asks of them. Nothing on npm can be taken back after a few days, so how a release is made is written down before the first one.

## Decision

**Two packages with one version.** `medusa-plugin-storefront-studio` and `medusa-storefront-studio-react` are released together, also when only one has changed, so that a store that has the same version of both has two that were tested together. The apps of this repository are never released.

**The first version is `0.1.0`.** Before `1.0.0`, a new middle number, such as `0.2.0`, can break something, and the last number never does. npm's `^0.1.0` takes only `0.1.x`, so no store gets a break by itself. `1.0.0` is the owner's decision.

Amended 2027-01-02: until `1.0.0` both packages are called a beta, in the READMEs and the developers' guide, because other stores may begin to use them while an API can still change. The numbers stay normal ones, without `-beta`, so that `npm install` finds them.

**What a version promises** is what a store writes against: the plugin's options, its entry points `/blocks`, `/content-types` and `/workflows`, the permission `storefront_content`, the module's name with `findFormMessage`, the Store API and the admin API, the events and hooks, the messages of the preview, and what the React package exports. What a store copies from `apps/storefront` is its own, and the admin's screens can change in any version, like every other path of the package. The README lists all of it under "Public API". Amended 2027-01-02 (D36). The constant with the module's name is in it too. Amended 2027-01-02 (D37).

**The changelog** has a section for each version, with what an update asks of a store in bold: a migration, a new peer dependency, a new setting. Work that is merged and not released is under "Unreleased".

**The owner publishes,** from a clean checkout of the default branch on which `pnpm gate` was green, with the steps in [the guide for a release](../releasing.md). Nobody and nothing else does: there is no token for npm in this repository or in CI. The commit gets the tag `v<version>`.

**The hosting check** is `pnpm test:hosting`: the live preview with the admin behind a public tunnel and the storefront on a real host. It needs the internet and accounts, so it is not in the gate. It is run before a release that changes the preview, the example storefront's headers or the version of Next.js.

## Consequences

- A store sees from the number alone whether it can update without reading.
- A release of one package makes an empty one of the other.
- The links in the READMEs lead into this repository, so they work on npm's pages only once it is public. Amended 2027-01-02 (D37): in the published packages they lead to the tag of the version, because npm leads a relative link to the default branch, where the documents are already those of a later version.

## Alternatives

- A version of its own for each package: declined, because a store would need a table of which go together.
- `1.0.0` at once: declined for now; no store has used the plugin yet, and what the first ones find may need a break.
- Publishing from CI: declined; CI runs only by hand, and the owner's own login is the safer one.

## Rules

The rules that follow from this record are in [releases.md](../../.claude/rules/releases.md) and [storefront.md](../../.claude/rules/storefront.md), each with the number of its records.
