# Roadmap

What comes next, in which order, and what can be built at the same time. What is done is in [SHIPPED.md](SHIPPED.md), and what each thing should do is in the [product spec](../product-spec.md).

## Third release, 0.3.0

| | Delivers | Waits for | Migration |
| --- | --- | --- | --- |
| D25 | Scheduled publishing | steps 4 and 5: the drawn screens | yes |
| D27 | Version note in Site settings | the drawn screens | no |

D24, D26 and D28 are in `development`. The others can be built side by side, and go there in the order D25, D27. Each merges `development` into itself before its gate, and makes its migration again when another one was merged first. Expect conflicts in `service.ts`, `en.json`, the plugin's README and the tests that list all tables. After the last merge, the combination gets a review of its own.

**Screens first.** The screens of D25, D26 and D27 are drawn in the "Storefront Studio screens" artifact, and the owner confirms them before they are built. What has no screen can start before that.

**Medusa's patterns** ([0023](../adr/0023-medusas-patterns-first.md)) were looked up in 2.25.9. Each lane's plan names them, and where it differs.

### D25. Scheduled publishing

Medusa's way: `starts_at` and `ends_at` with the status "Scheduled", as on price lists, and a scheduled job that runs a workflow. Price lists are compared with the clock on each read. That does not fit here, because a publish checks addresses under locks and writes translations to Medusa.

1. **Schedule, change and cancel:** a version with the status `scheduled` and its `starts_at`, one for each entry, checked as a publish is. It keeps the content as it was scheduled, and later edits stay in the draft. A publish by hand takes the schedule away.
2. **The job,** every minute: what is due goes live through `storefrontStudioPublishEntryWorkflow`. The entry's row lock makes it safe to run twice. What is refused stays as it was, with the reason, and sends a notification to the admin's `feed`. It is not tried again by itself.
3. **`ends_at`** takes an entry offline by the same job. It is refused for what is placed and for what cannot be unpublished.
4. **The editor:** the time in the publish summary, and a scheduled entry that can be changed or cancelled.
5. **Lists, history and guides:** the status, its filter and what happened.

### D27. Version note

Medusa has nothing to follow: `GET /admin/plugins` has names only.

1. **One card in Site settings** with the installed version, a newer one and the changelog. The server asks npm at most once a day and only when the screen is opened, sends nothing but the package's name, and `updateCheck: false` turns it off.

## Later

- "Used on these pages" on a product, from the table of D28
- A page tree with parents, in place of typed addresses with slashes
- Content in Medusa's store search
- Blocks nested inside other blocks
- Support for Medusa's own roles, never required
- A rate limit or captcha for forms, if the trap field is not enough
