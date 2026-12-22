# Storefront Studio

A [Medusa](https://medusajs.com) plugin for the content around your products: pages built from blocks, navigation menus, site settings and rich product descriptions, all managed in the Medusa admin. A store does not need a separate CMS beside it.

> **Status: before the first release.** The repository is set up and the plugin installs, but it has no features yet. [The product spec](docs/product-spec.md) says what it will do.

## What is in here

| Folder | Contents |
| --- | --- |
| `packages/plugin` | The plugin, published as `medusa-plugin-storefront-studio` |
| `apps/store` | A standard Medusa store with demo products, used to develop and test the plugin |
| `docs` | The product spec, notes on Medusa's behaviour, and Slipway's plans and decision records |

The spec also describes `packages/storefront` (the React package) and `apps/storefront` (a Next.js storefront for the live preview). They are added by the deliverables that need them.

## Run it

You need Node.js 22.23.4 or later, [pnpm](https://pnpm.io) 10 and Docker.

```sh
pnpm install
cp apps/store/.env.template apps/store/.env
pnpm db:up
pnpm db:migrate
pnpm --filter store user -e admin@example.com -p supersecret
pnpm dev
```

The admin is at <http://localhost:9000/app>. `pnpm dev` rebuilds the plugin on each change: the store restarts for server code, and admin screens update in place.

## Check it

| Command | What it runs |
| --- | --- |
| `pnpm check` | Plugin build, lint, types and unit tests; needs no database |
| `pnpm gate` | `check`, then the store's production build and the API tests; needs `pnpm db:up` |

CI runs `pnpm gate` on every pull request.

After changing a data model, generate its migration from `packages/plugin`, with `DB_USERNAME` and `DB_PASSWORD` set as in `apps/store/.env.template`:

```sh
pnpm exec medusa plugin:db:generate
```

## Setup

This repository uses two plugins for Claude Code. Their settings are committed, but each clone installs the plugins once:

```sh
claude plugin marketplace add machxi-dev/slipway --scope project
claude plugin marketplace add medusajs/medusa-agent-skills --scope project
claude plugin install slipway@slipway --scope project
claude plugin install medusa-dev@medusa --scope project
```

- [Slipway](https://github.com/machxi-dev/slipway) runs the scope → build → ship workflow.
- [medusa-dev](https://github.com/medusajs/medusa-agent-skills) is Medusa's own plugin: skills for building modules, workflows, API routes and admin screens, plus the MedusaDocs MCP server, which searches Medusa's documentation. It needs no account.
