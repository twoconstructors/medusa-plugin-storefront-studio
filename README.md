# Storefront Studio

A [Medusa](https://medusajs.com) plugin for the content around your products: pages built from blocks, navigation menus, site settings and rich product descriptions, all managed in the Medusa admin. A store does not need a separate CMS beside it.

> **Status: before the first release.** Pages with seven kinds of blocks, Hero, Product grid, Image with text, Rich text, FAQ, Contact form and Call to action, and with blocks that a store [defines itself](packages/plugin/README.md#your-own-blocks), can be drafted, translated, published and read, with an address in each of the store's languages. They are for all sales channels or chosen ones, and each channel can have its own homepage. Medusa's admin has a Storefront section with a list of the pages, where you can search, filter and sort them, duplicate, unpublish and delete one, and choose the homepages, and an editor that creates, changes, translates and publishes them, with a live preview of the draft on your own storefront, undo and redo, and a history of published versions to look at and restore. A media library has the images for them, with an alt text in each language. What visitors send through a contact form is stored, listed under Form messages and, if you want, announced by email. Each product of the store can have a rich description with blocks, which is written from Medusa's page of the product or from a list of all products, in the same editor, and is deleted with its product. Site settings, with a logo, contact details, an announcement, social links and texts for search engines, are drafted, translated and published in the same way, once for all sales channels or with a set of its own for each. Navigation menus are built as a tree for each place of the storefront, such as its header, also with a different one for a sales channel. Their items, and the links in blocks, can lead to a page, a product, a collection or a category, and follow it when its address changes. [The plugin's README](packages/plugin/README.md) describes the setup with its peer dependencies, the screens, the routes, the events and the hook, and [the product spec](docs/product-spec.md) says what is planned.

## What is in here

| Folder | Contents |
| --- | --- |
| `packages/plugin` | The plugin, published as `medusa-plugin-storefront-studio` |
| `packages/storefront` | [React components for storefronts](packages/storefront/README.md), `medusa-storefront-studio-react`, not published yet |
| `apps/store` | A standard Medusa store with demo products, used to develop and test the plugin |
| `apps/storefront` | A Next.js storefront that shows the store's pages, its products at `/products/:handle`, its menus and previews, each language at an address such as `/de`, and an example to copy from |
| `docs` | The product spec, notes on Medusa's behaviour, and Slipway's plans and decision records |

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

A package or an app is built again only when its files, the packages it uses, the settings, the lockfile or the build itself changed. `node scripts/build.cjs packages --force`, or `apps`, builds in any case. The API tests and the browser tests run up to four files at the same time, by the number of processor threads. Each browser worker starts a store and a storefront of its own, and their logs are in `apps/store/test-results`.

CI runs all of `pnpm gate` on Linux, and only when it is started by hand: `gh workflow run ci.yml --ref <branch>`. Do so before a release to npm, because the gate runs on the computer of whoever merges. The job `gate` passes only when all the others did. A browser job that fails keeps `apps/store/test-results` as an artifact of the run for a week.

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

This repository uses two plugins for Claude Code. Their settings are committed, but each clone installs the plugins once:

```sh
claude plugin marketplace add twoconstructors/slipway --scope project
claude plugin marketplace add medusajs/medusa-agent-skills --scope project
claude plugin install slipway@slipway --scope project
claude plugin install medusa-dev@medusa --scope project
```

- [Slipway](https://github.com/twoconstructors/slipway) runs the scope → build → ship workflow.
- [medusa-dev](https://github.com/medusajs/medusa-agent-skills) is Medusa's own plugin: skills for building modules, workflows, API routes and admin screens, plus the MedusaDocs MCP server, which searches Medusa's documentation. It needs no account.
