# Storefront Studio

A Medusa plugin (`packages/plugin`) and the store it is developed against (`apps/store`), in one pnpm workspace.

- **What to build:** [docs/product-spec.md](docs/product-spec.md). It is long; read the section you need.
- **Before touching models, translations, admin screens or workflows:** read [docs/medusa-notes.md](docs/medusa-notes.md). It lists Medusa behaviour that was found by testing and is easy to get wrong.
- **Names:** the package is `medusa-plugin-storefront-studio`, tables start with `storefront_studio_` (`TABLE_PREFIX`), and the admin menu item is "Storefront".
- The store uses the plugin's build output (`.medusa/server`). Run `pnpm --filter medusa-plugin-storefront-studio build` before testing the store by hand; `pnpm check` and `pnpm dev` do it themselves.
- **Medusa's own plugin, `medusa-dev`:** use its `building-with-medusa` and `building-admin-dashboard-customizations` skills for general Medusa patterns, and its MedusaDocs MCP server to look up APIs. Where they differ from the spec, `docs/medusa-notes.md` or the Slipway rules, this repository wins.
- **MedusaDocs sends what you write to Medusa:** keep questions general, leave out its optional `context` field, and call `submit_medusa_feedback` only when the owner says yes.
- **Migrations for the plugin's models:** run `pnpm --filter medusa-plugin-storefront-studio exec medusa plugin:db:generate`, not `/medusa-dev:db-generate`, which runs `db:generate` and is for modules inside a store. It needs `DB_USERNAME` and `DB_PASSWORD`. Apply them with `pnpm db:migrate`, not `/medusa-dev:db-migrate`.
- Upgrade all `@medusajs/*` packages together, in both `packages/plugin` and `apps/store`.
- **While building, run only the tests that the change reaches:** `slipway run test-browser <file> <file>` for the browser files that the plan's step names or the change touches, and one run of all of them at the end, not one each. The full browser suite and the full API suite run in `slipway run gate`, once, when a lane ships or a branch merges.
- **CI runs only by hand** ([README](README.md)), so a lane's `CI:` is `off` and the local gate is the proof.
- Scripts must run on Windows too: set variables with `cross-env`, and do not use `*` in file or folder names.
- Publishing to npm and making this repository public are the owner's decisions.

<!-- slipway -->
## Slipway

This repository runs the scope → build → ship workflow of the Slipway plugin. A lane closes with `/slipway:ship`; Claude Code's own `/ship` is for ad-hoc branches outside a lane. Commands are run with `slipway run <name>` (see `slipway.config.json`), never by their tool's own name.
