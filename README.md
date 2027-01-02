# Storefront Studio

A [Medusa](https://medusajs.com) plugin for the content around your products: pages built from blocks, a blog, navigation menus, site settings and rich product descriptions, all managed in the Medusa admin. A store does not need a separate CMS beside it.

> **Beta.** Until version 1.0.0, any API can change between versions. What breaks is in [the changelog](CHANGELOG.md), and always comes with a new middle number, such as 0.5.0. npm does not install one by itself when your `package.json` has a range such as `^0.4.0`.

- **[Guide for developers](docs/guides/developers.md):** install the plugin, show its content in a storefront, and go live.
- **[Guide for editors](docs/guides/editors.md):** write pages, menus, translations and product descriptions in the admin.
- **[The plugin's README](packages/plugin/README.md):** its options, and what your code can rely on.
- **[Reference](docs/reference/README.md):** every option, screen, route, event and hook.
- **[Changelog](CHANGELOG.md)**

It needs Medusa 2.23.0 or later:

```sh
npm install medusa-plugin-storefront-studio
```

![The editor, with the page's blocks on the left and the live preview on the right](docs/guides/images/editor.png)

## What it does

- **Pages** from seven kinds of blocks, and from [blocks that your store defines itself](docs/reference/blocks.md#your-own-blocks), with drafts, a history of versions and a live preview on your real storefront.
- **Publishing at a chosen time,** and taking content offline at one.
- **Translations** of every text, with an address in each of the store's languages.
- **Sales channels:** pages for all of them or chosen ones, and a homepage, menus and settings of their own.
- **A blog:** posts with a cover, an author, a date and categories.
- **[Content types of your own](docs/reference/content-types.md#your-own-content-types),** such as shop locations or recipes, with the same editor.
- **Navigation menus** whose links follow a page, a product, a collection or a category to its new address.
- **Rich product descriptions,** and content for collections and categories, written from Medusa's own pages of them.
- **Redirects** from the addresses that a page had before, and from those of an earlier shop, one by one or from a CSV file.
- **Site settings, a media library, and a contact form** with a list of what visitors sent.

The content comes from a Store API, so any storefront can show it. [What comes in later versions](docs/plan/ROADMAP.md) is in the roadmap.

## What is in here

| Folder | Contents |
| --- | --- |
| `packages/plugin` | The plugin, published as `medusa-plugin-storefront-studio` |
| `packages/storefront` | [React components for storefronts](packages/storefront/README.md), published as `medusa-storefront-studio-react` |
| `apps/store` | A standard Medusa store with demo products, used to develop and test the plugin |
| `apps/storefront` | A Next.js storefront that shows the store's pages, its products at `/products/:handle`, its menus and previews, each language at an address such as `/de`, and an example to copy from |
| `docs` | The guides, the reference, the product spec, notes on Medusa's behaviour, the plans and the decision records |

## Run it

You need Node.js 22.23.4 or later, [pnpm](https://pnpm.io) 10 and Docker.

```sh
pnpm install
pnpm dev:setup
pnpm dev
```

The admin is at <http://localhost:9000/app>. Sign in with `admin@example.com` and `supersecret`. The storefront is at <http://localhost:8000>, and answers with a 404 until the store has a homepage.

`pnpm dev:setup` is for the first run, and is safe to repeat. It creates `apps/store/.env` if there is none, starts PostgreSQL in Docker, builds the plugin and the React package, creates the tables, adds the demo products, the admin user and two languages to translate into, German and Latvian, and writes the store's publishable API key to `apps/storefront/.env`. `pnpm dev` starts the database if it is not running, then the store and the storefront, and rebuilds the plugin and the React package on each change: the store restarts for server code, and admin screens and the storefront update in place.

| Command | What it does |
| --- | --- |
| `pnpm db:up` | Starts the database container, `medusa-plugin-storefront-studio-postgres` |
| `pnpm db:down` | Stops it and keeps the data |
| `pnpm db:migrate` | Applies new migrations |
| `pnpm db:seed` | Adds the demo products, the admin user and the storefront's API key, if they are missing, and German and Latvian to a store without languages |
| `pnpm db:reset` | **Deletes all local data**, then runs `pnpm dev:setup` again |

The database uses port 5432. If Docker says the port is taken, stop the other PostgreSQL first.

## Check it

| Command | What it runs |
| --- | --- |
| `pnpm check` | Builds of the plugin and the React package, lint, types and unit tests; needs no database |
| `pnpm gate` | `check`, then the production builds of the store and the storefront, the API tests and the browser tests; needs `pnpm db:up` |
| `pnpm test:browser` | Builds the packages, the store and the storefront, and runs the browser tests. Add a name, such as `storefront-section`, to run one file |
| `pnpm test:medusa 2.23.0` | `gate` on another version of Medusa, in a copy of the workspace in the folder for temporary files. Add a command in quotes to run that instead, such as `"pnpm test:browser live-links"`. `latest` is the newest version |
| `pnpm test:package` | Installs the packed packages in empty folders and loads every entry of their `exports`, in about a minute |
| `pnpm test:update` | Fills a new store with the newest released version, updates it to this one, and compares all content, in about two minutes; needs `pnpm db:up`. Add a version, such as `0.3.0`, to start from that one; older ones lack what it fills |
| `pnpm test:hosting` | The live preview on real public hosting, before some releases ([how](docs/releasing.md#2-check)). It is not part of the gate |

A package or an app is built again only when its files, the packages it uses, the settings, the lockfile or the build itself changed. `node scripts/build.cjs packages --force`, or `apps`, builds in any case. The API tests and the browser tests run up to four files at the same time, by the number of processor threads. Each browser worker starts a store and a storefront of its own, and their logs are in `apps/store/test-results`.

**A test that fails and passes the second time is named at the end, and the run fails.** Repair it. If that has to wait, put it in `apps/store/integration-tests/known-flaky.json` with the reason and the day.

CI runs on Linux:

- **By hand,** all of `pnpm gate`, `test:package` and `test:update`: `gh workflow run ci.yml --ref <branch>`. Do so before [a release](docs/releasing.md) and for a change of the workflow, the dependencies or the build, because the gate runs on the computer of whoever merges. With `-f medusa=2.23.0`, the gate runs on that version of Medusa.
- **Each Monday,** the gate on the newest Medusa, and the two package checks as they are. GitHub writes to the owner when it fails, and stops these runs after 60 days without a change in the repository.
- **On each push to `main`,** only `pnpm check`. Pull requests have no CI.

Its job `gate` passes only when all the others did. A browser job that fails keeps `apps/store/test-results` as an artifact of the run for a week.

The browser tests use [Playwright](https://playwright.dev) and need its Chromium once on each machine, and again after an upgrade of Playwright:

```sh
pnpm --filter store exec playwright install chromium
```

They start the production builds of the store and the storefront on free ports, with a database of their own that is dropped afterwards. When a test fails, `apps/store/test-results` has its trace and both logs.

After changing a data model, generate its migration from `packages/plugin`, with `DB_USERNAME` and `DB_PASSWORD` set as in `apps/store/.env.template`:

```sh
pnpm exec medusa plugin:db:generate
```

## Setup

This repository uses one plugin for Claude Code. Its settings are committed, but each clone installs it once:

```sh
claude plugin marketplace add medusajs/medusa-agent-skills --scope project
claude plugin install medusa-dev@medusa --scope project
```

[medusa-dev](https://github.com/medusajs/medusa-agent-skills) is Medusa's own plugin: skills for building modules, workflows, API routes and admin screens, plus the MedusaDocs MCP server, which searches Medusa's documentation. It needs no account.
