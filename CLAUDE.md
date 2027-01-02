# Storefront Studio

A Medusa plugin (`packages/plugin`) and the store it is developed against (`apps/store`), in one pnpm workspace.

- **What to build:** [docs/product-spec.md](docs/product-spec.md). It is long; read the section you need.
- **What it does now,** in every detail: [docs/reference](docs/reference/README.md). A change that a store or an editor notices changes its page too.
- **Before touching models, translations, admin screens or workflows:** read [docs/medusa-notes.md](docs/medusa-notes.md). It lists Medusa behaviour that was found by testing and is easy to get wrong.
- **Names:** the package is `medusa-plugin-storefront-studio`, tables start with `storefront_studio_` (`TABLE_PREFIX`), and the admin menu item is "Storefront".
- The store uses the plugin's build output (`.medusa/server`). Run `pnpm --filter medusa-plugin-storefront-studio build` before testing the store by hand; `pnpm check` and `pnpm dev` do it themselves.
- **Medusa's own plugin, `medusa-dev`:** use its `building-with-medusa` and `building-admin-dashboard-customizations` skills for general Medusa patterns, and its MedusaDocs MCP server to look up APIs. Where they differ from the spec, `docs/medusa-notes.md` or `.claude/rules`, this repository wins.
- **Medusa's patterns first.** Where Medusa has a pattern for a relation, a workflow, a route or a feature, follow it. Another way needs a reason that can be checked, written in the plan; "simpler" is not one. [Record 0023](docs/adr/0023-medusas-patterns-first.md) has the common patterns and the exceptions so far.
- **In a cloud session `medusa-dev` is not loaded.** Run `claude plugin marketplace add medusajs/medusa-agent-skills` and `claude plugin install medusa-dev@medusa`, then read the `SKILL.md` you need, and its references, under `~/.claude/plugins/cache/medusa/medusa-dev/`. The docs server answers MCP calls sent with `curl` to `https://docs.medusajs.com/mcp`.
- **MedusaDocs sends what you write to Medusa:** keep questions general, leave out its optional `context` field, and call `submit_medusa_feedback` only when the owner says yes.
- **Migrations for the plugin's models:** run `pnpm --filter medusa-plugin-storefront-studio exec medusa plugin:db:generate`, not `/medusa-dev:db-generate`, which runs `db:generate` and is for modules inside a store. It needs `DB_USERNAME` and `DB_PASSWORD`. Apply them with `pnpm db:migrate`, not `/medusa-dev:db-migrate`.
- Upgrade all `@medusajs/*` packages together, in both `packages/plugin` and `apps/store`.
- **The plugin supports Medusa from 2.23.0 on.** Before you use something that a newer version brought, look whether it is there, and prove it with `pnpm test:medusa 2.23.0 "pnpm test:browser <file>"`.
- Scripts must run on Windows too: set variables with `cross-env`, and do not use `*` in file or folder names.
- Publishing to npm is the owner's decision, and only the owner does it. This repository is public: everything that is pushed can be read by anyone.

## Rules by area

`.claude/rules` has the rules in force. Claude Code loads a file when you read a file it is for. When you work with a shell instead, read it yourself first:

| File | For work on |
| --- | --- |
| `content.md` | Anything of the plugin outside its admin screens: definitions, service, workflows, API. Also the editor's blocks, fields and menu tree |
| `images.md` | The library of images: uploads, where an image is used, alt texts |
| `api.md` | Admin and Store API routes, and the service and workflows behind them, beside `content.md` |
| `admin.md` | Admin screens and browser tests |
| `storefront.md` | The React package, the example storefront, the preview |
| `releases.md` | Versions, the changelog, npm, migrations, and where a document goes |

A rule stands in one file, in one or two sentences. Add one only for what would be easy to get wrong, and split a file that grows past about 16 KB. The reasons are in the records in `docs/adr`.

## How we work

The reasons are in [record 0018](docs/adr/0018-a-lighter-process.md). What is planned is in [docs/plan/ROADMAP.md](docs/plan/ROADMAP.md).

1. **Plan.** A deliverable has one branch, one pull request and one short plan, `docs/plan/D<n>.md`: what it delivers, how Medusa does the same and where the plan differs, the decisions, and steps with the tests that prove each.
2. **Ask the owner** before anything that is expensive to change later: a table, what a store's code or a storefront uses, weaker security, a new runtime dependency. For a small one, take the option you would recommend, write it in the plan under "Decisions", and go on.
3. **Build a step.** Run only the tests that it reaches: `pnpm test:integration <file>`, `pnpm test:browser <file> <file>`. End it with `pnpm check`.
4. **Review each step once,** in a fresh context that did not build it. Check each finding, fix the real ones, and run again only the tests that the fixes reach. Write what a store notices under "Unreleased" in `CHANGELOG.md`, and say in the commit what was built, tested and found.
5. **Before the merge,** merge `main` into the branch and run `pnpm gate` once on the result, not after each step. The owner says when to merge.
6. **GitHub Actions does not run for a branch** ([README](README.md#check-it)). Start it by hand once before a release, and for a change of the workflow, the dependencies or the build. The gate proves everything else. By itself it runs each Monday on the newest Medusa, and `pnpm check` on a push to `main`.

A record is not changed once it is merged, except by the deliverable that changes what it decides: add a dated "Amended" sentence, or write a new record that supersedes it.
