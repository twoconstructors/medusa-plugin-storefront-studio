# Release a version

The steps to publish both packages on npm. Only the owner does this, from their own computer: nothing in this repository or in CI can publish ([record](adr/0017-releases.md)).

**Nothing on npm can be put right in place.** A version number can never be used again, and a package can be taken back only within a few days and only while nobody depends on it. So the checks come first.

## Before the first release

- **An npm account** with [two-factor authentication](https://docs.npmjs.com/configuring-two-factor-authentication). Sign in with `npm login`, and look at `npm whoami`. The account that publishes a name first owns it.
- **Make this repository public at the same time.** The pages of the packages on npm link to its guides, its example storefront and its issues, and none of these work while it is private. Its whole history becomes public too, not just the last state.
- **The hosting check** below passed on 2026-12-30, with the storefront on Vercel. It is needed again only after the changes that it names.

## 1. Prepare

On a branch:

1. Give both `packages/plugin/package.json` and `packages/storefront/package.json` the new version. A test compares them.
2. In `CHANGELOG.md`, put the version and the day above what is under "Unreleased", as `## 0.2.0 (2027-01-31)`, and leave an empty "Unreleased" above it.
3. If the version has migrations, its row in the table of [the guide for developers](guides/developers.md#go-back-a-version) says how many and what going back deletes. A test compares the numbers.
4. Merge it.

## 2. Check

On a clean checkout of `main`:

```sh
git switch main
git pull
git status --short
pnpm install --frozen-lockfile
pnpm db:up
pnpm gate
```

`git status` must print nothing, and the gate must be green.

Then run it on the oldest version of Medusa that the plugin supports, and on the last one without `toast.custom`. Each run takes as long as the gate:

```sh
pnpm test:medusa 2.23.0
pnpm test:medusa 2.24.1
```

Then look at what a store gets: both packages in an empty folder, and the update of a store with content from the version that is on npm now:

```sh
pnpm test:package
pnpm test:update
```

**The hosting check** is needed when the preview, the headers of the example storefront or the version of Next.js have changed since the last release. It puts a throwaway store on a public address behind a temporary [Cloudflare tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/), and the example storefront on [Vercel](https://vercel.com). Then it tests in a browser that typing appears in the preview, that the token is renewed, and that another site cannot show the preview page. At the end it takes both away again. It needs [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and a login to Vercel:

```sh
npx vercel login
pnpm test:hosting
```

`pnpm test:hosting:tunnel` puts the storefront behind a second tunnel. It needs no account, and proves less: no real host for storefronts has added its own headers.

The check takes a few minutes, and longer while Cloudflare is [slow to publish the address](https://github.com/cloudflare/cloudflared/issues/1835) of a new tunnel: it waits for that for up to 40 minutes. On Windows, open a new terminal after installing `cloudflared`, or it is not found. If a run is cut off, delete its project on Vercel with the command that it printed.

## 3. Look at what will be published

```sh
pnpm -r --filter "./packages/*" publish --dry-run
```

It builds both packages and lists their files. There should be no tests, no `.env` and nothing that you do not know. While a package is packed, the links in its README lead to the tag of its version, so that npm's page of a version has the documents of that version. Afterwards `git status` must print nothing. If it lists a README, a pack was cut off: run `git checkout` on that file. Use `pnpm publish` and never `npm publish`.

## 4. Publish

```sh
pnpm -r --filter "./packages/*" publish --access public
```

It asks for a one-time password or opens the browser. A package whose version is on npm already is skipped, so the command can be repeated when one of the two failed.

**A new package needs some minutes on npm,** which checks it first. Until then `npm view` shows the placeholder `0.0.0-stage`, and an install fails with a `404`. For `0.1.0` it took one minute for the React package and six for the plugin. When it stays so for more than half an hour, look at the tab "Staged Packages" on npmjs.com for a version that [waits for your approval](https://docs.npmjs.com/staged-publishing/).

Then look at both versions:

```sh
npm view medusa-plugin-storefront-studio version
npm view medusa-storefront-studio-react version
```

## 5. Tag

Do this at once: until the tag is there, the links on npm's pages lead nowhere.

```sh
git tag v0.1.0
git push origin v0.1.0
```

With the version that you have published in place of `0.1.0`.

Make a [release on GitHub](https://github.com/twoconstructors/medusa-plugin-storefront-studio/releases/new) from the tag, with the section of the changelog as its text.

**Medusa's list of [integrations](https://medusajs.com/integrations)** is made from public npm packages with certain keywords, which the plugin has. Whether and when Medusa lists it is up to them.

## When a version is broken

Publish the next one with the fix. Until then, warn whoever installs it:

```sh
npm deprecate medusa-plugin-storefront-studio@0.1.0 "Use 0.1.1: …"
```
