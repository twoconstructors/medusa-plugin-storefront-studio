# Roadmap

What comes next, in which order, and what can be built at the same time. What is done is in [SHIPPED.md](SHIPPED.md), and what each thing should do is in the [product spec](../product-spec.md).

## Third release, 0.3.0

| | Delivers | Waits for | Migration |
| --- | --- | --- | --- |
| D24 | Medusa 2.23 and 2.24 | nothing | no |
| D25 | Scheduled publishing | steps 4 and 5: the drawn screens | yes |
| D26 | Redirects that an editor types | steps 3 and 4: the drawn screens | yes |
| D27 | Version note in Site settings | the drawn screens | no |
| D28 | The products of a grid in a join table | nothing | yes |

All five can be built side by side, and go into `development` in the order D24, D28, D26, D25, D27. Each merges `development` into itself before its gate, and makes its migration again when another one was merged first. Expect conflicts in `service.ts`, `en.json`, the plugin's README and the tests that list all tables. After the last merge, the combination gets a review of its own.

**Screens first.** The screens of D25, D26 and D27 are drawn in the "Storefront Studio screens" artifact, and the owner confirms them before they are built. What has no screen can start before that.

**Medusa's patterns** ([0023](../adr/0023-medusas-patterns-first.md)) were looked up in 2.25.9. Each lane's plan names them, and where it differs.

### D24. Medusa 2.23 and 2.24

Seen in a trial on 2027-01-01: `pnpm check` passes unchanged on 2.24.3. Missing in older versions are `skipDeletedAtIndex()` of a model and `toast.custom` (both from 2.24.2), and the `code` of an error in the JS SDK (from 2.24.0). Without the index setting, 933 of 937 API tests pass on 2.23.0. Of the other four, two (`content-blog`) expect an `Error` where 2.23 rejects with a plain object; one each in `content-store-languages` (a `500` for two `locale` parameters) and `custom-block-definitions` (another text in the log) is still to be looked at. The browser tests were not run there.

1. **Do without the three:** a helper for the models that calls the method where there is one, a message without our own component where `toast.custom` is missing, and the `code` from `postWithDetails`. No change for stores on 2.25.
2. **A command that runs all tests on a chosen version of Medusa,** in a copy of the workspace. Then the peer ranges begin at 2.23.0, after an install of the packed plugin in a new 2.23.0 store. The guides and the spec say which versions are tested.

### D25. Scheduled publishing

Medusa's way: `starts_at` and `ends_at` with the status "Scheduled", as on price lists, and a scheduled job that runs a workflow. Price lists are compared with the clock on each read. That does not fit here, because a publish checks addresses under locks and writes translations to Medusa.

1. **Schedule, change and cancel:** a version with the status `scheduled` and its `starts_at`, one for each entry, checked as a publish is. It keeps the content as it was scheduled, and later edits stay in the draft. A publish by hand takes the schedule away.
2. **The job,** every minute: what is due goes live through `storefrontStudioPublishEntryWorkflow`. The entry's row lock makes it safe to run twice. What is refused stays as it was, with the reason, and sends a notification to the admin's `feed`. It is not tried again by itself.
3. **`ends_at`** takes an entry offline by the same job. It is refused for what is placed and for what cannot be unpublished.
4. **The editor:** the time in the publish summary, and a scheduled entry that can be changed or cancelled.
5. **Lists, history and guides:** the status, its filter and what happened.

### D26. Redirects that an editor types

Medusa's way: a model with workflows and admin routes of its own, `reference` and `reference_id` for a target of any kind, `sales_channel_id` for one channel, and the import of products for a CSV file.

1. **The table, its workflows and admin routes:** the old address with its query, a target or a typed address, and a sales channel or all. One address has one redirect in a channel, and a circle is refused.
2. **The store route** `GET /store/content/redirects?path=…`, which a storefront asks after a `404`. It answers for typed redirects first and then for old addresses ([0019](../adr/0019-old-addresses.md)). The route of 0.2.0 stays. The example storefront uses the new one.
3. **The list and its drawer,** with the link picker of the menus, and a warning where a live page has the address.
4. **The CSV import:** upload, summary, confirmation, notification. And the guides.

Not in it: patterns such as `/old/*`, and temporary redirects.

### D27. Version note

Medusa has nothing to follow: `GET /admin/plugins` has names only.

1. **One card in Site settings** with the installed version, a newer one and the changelog. The server asks npm at most once a day and only when the screen is opened, sends nothing but the package's name, and `updateCheck: false` turns it off.

### D28. The products of a grid in a join table

Medusa's way: a module link, which is a join table between two modules. It does not fit here for the reason that [0023](../adr/0023-medusas-patterns-first.md) gives for sales channels: a publish goes live in one transaction, and a link's table is not part of it. So it is a table of the plugin's own, as for the categories of a post (D22). The owner decided on 2027-01-01 to have it.

1. **The table:** a row for each product of a live grid, with the entry, the block, the product and its place, and an index on the product. The migration moves the products of the live grids there and drops the column `products`. The rows of a product that is deleted in Medusa go too, by the subscriber that is there already. Drafts and versions keep their list of ids, and the Store API and the editor stay the same.
2. **Blocks and types of stores, and the guides:** a `field.products()` of a store uses the same table, and has no column in the store's model any more. The owner decided this on 2027-01-01, because no production store has such a field yet. A `model.array()` column that is still there for it stops the start, and the error says to remove it with a migration and to publish those pages again. The changelog lists it as a breaking change, and [0012](../adr/0012-custom-blocks.md) is amended.

Not in it: a list of the pages that show a product. The table makes it possible.

## Later

- "Used on these pages" on a product, from the table of D28
- A page tree with parents, in place of typed addresses with slashes
- Content in Medusa's store search
- Blocks nested inside other blocks
- Support for Medusa's own roles, never required
- A rate limit or captcha for forms, if the trap field is not enough
