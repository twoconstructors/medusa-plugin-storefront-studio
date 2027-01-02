# Roadmap

What comes next, in which order, and what can be built at the same time. What is done is in [SHIPPED.md](SHIPPED.md), and what each thing should do is in the [product spec](../product-spec.md).

## Fourth release, 0.4.0

What the audit before 0.3.0 found and recommended, as far as it is not in 0.3.0 already. The codes S1 to U2 are the audit's.

| | Delivers | Audit | Waits for | Migration |
| --- | --- | --- | --- | --- |
| D29 | A limit for the contact form | S1 | nothing, in work | yes |
| D30 | Old form messages go by themselves, and a hook for a store's own check | S5, S1 | D29 merged | no |
| D31 | Select and delete several redirects or messages | U1 | nothing, built | no |
| D32 | A permission for content in stores with Medusa's roles | S2 | the owner's decision | no |
| D33 | The service in files by subject | P1 | D29, D30 and D31 merged | no |
| D34 | The admin's stylesheet in files by screen | C1 | D31 merged, built | no |

**What can run side by side.** D29 and D31 now, and D32 as soon as it is decided. Of these, D29, D30 and D31 edit `service.ts`. D31 and D32 both edit the middlewares of redirects, a few lines each. D33 moves most of `service.ts`, so it starts when D29, D30 and D31 are merged, and no other lane edits that file until it is merged. D32 and D34 do not touch it and can run beside it.

Each lane writes its plan as `docs/plan/D<n>.md`, merges `development` into itself before its gate and goes into `development`. After the last merge, the combination gets a review of its own. `main` stays at 0.3.0 until the owner asks for the release.

### D29. A limit for the contact form

`forms: { maxPerHour }`, 60 for each form unless a store says otherwise, and `0` for none. Over it, the answer is `429` with `too_many_messages`. Its thread writes the plan.

### D30. Old form messages go by themselves

Medusa's way: a scheduled job that runs a workflow and is safe to run twice, as the plugin's own for schedules. For the hook: `createHook("validate", …)` in the workflow and `additional_data` in the body, as on Medusa's routes.

1. **`forms: { keepDays }`,** a whole number of days. Left out, messages stay until someone deletes them, as today: an update must not delete anything by itself. Once a day, a job deletes what is older, in batches. The list says how long messages are kept, when the option is set. It changes what [0016](../adr/0016-form-messages.md) decided, so that record is amended.
   Tests: an old message goes, a new one stays, nothing goes without the option, two runs at once, more than one batch, and each wrong value of the option.
2. **The hook `validate`** of `storefrontStudioSubmitFormWorkflow`, before the message is stored, with `additional_data` from the body. A store can check a captcha there. Without `additional_data`, the route takes the same bodies as before.
   Tests: a hook that refuses stores nothing and sends nothing, its message reaches the storefront, and the trap field still answers as if the message was stored.

Not in it: one email for many messages. The limit of D29 already caps them, and collecting them would delay each email.

### D31. Select and delete several

Medusa's way: a checkbox for each row and a command bar, as on its lists, with `CommandBar` of `@medusajs/ui` (there in 4.3.0, which Medusa 2.23.0 has, and now). On the server `POST …/batch` with `{ delete: [ids] }` and the answer `{ deleted: { ids, object, deleted } }`, as `/admin/products/batch`.

1. **The batch routes** for redirects and form messages. Redirects use `storefrontStudioDeleteRedirectsWorkflow`, which takes a list already. Messages get `storefrontStudioDeleteFormMessagesWorkflow` with `ids`, and the workflow for one message stays for the stores that call it. Each is all or none, for up to 10,000 ids, which is what one import can add. The body of these routes needs a higher size limit than Medusa's default. Deleting messages asks for the same permission as deleting one.
   Tests: all or none with an id that is gone, an id twice, too many, 10,000 at once, and a role without the permission.
2. **The two lists:** checkboxes for the rows of the page, a bar with the number and "Delete", and one question that names the number. When the whole page is selected, the bar also offers all that the search and the filters find. A page has 20 rows, so without this a wrong import of 10,000 redirects would take 500 rounds. Changing the search, a filter or the page drops the selection.
   Tests: select one, the page and all that is found; delete; a refused delete; a lost answer; a phone; and both lists in `accessibility.spec.ts`.

Not in it: pages, posts and images. A page is deleted by typing its name, and an image only when nothing uses it.

### D32. A permission for content

Medusa's way, looked up in its documentation and in 2.23.0 and 2.25.9: `buildPolicies` and `createRbacPoliciesWorkflow` in a data migration script, and `authorize` on the routes. All three are in 2.23.0. `db:migrate` also runs the scripts of a plugin, in its folder `migration-scripts`. The audit proposed to create the policies at each start; the script is what Medusa documents. `authorize` lets everyone through in a store without roles.

1. **The policies:** `storefront_content` with `read`, `create`, `update` and `delete`. The script is switched off with `defineFileConfig` where roles are not installed, as Medusa's own script for its first role is, and must then not count as done, so that a store that gets roles later has the policies after its next `db:migrate`. It leaves out a policy that is there.
2. **The routes** for entries, placements, redirects, links, definitions, languages, storefronts and the version ask for it. Publishing, scheduling and placing count as `update`. Images, messages and the lists of products keep Medusa's own permissions that they ask for now. The admin says what is missing, and disables what the role may not do.
3. **README, record and changelog,** as a breaking change for stores with roles: until a role has the permission, its users cannot open the content. Medusa's super admin has every permission.

Tests: the middlewares with the module there and not there, as for `may-read.ts`, a list of all admin routes that fails when one asks for nothing, and the script with a stand-in for the module. **It cannot be tried with real roles here,** because Medusa starts them only with a licence key.

### D33. The service in files by subject

Medusa's way is one service class for a module, and it stays one. Every public method keeps its name, its decorators and its place on the class, because Medusa's transactions depend on them. Its body moves to a function in the file of its subject.

1. **Form messages, redirects and images,** with their SQL.
2. **Placements, the lists and the schedule.**
3. **Drafts, publishing and texts,** last, because they share the locks.

No file over about 1,000 lines, and `service.ts` below 1,500. A commit only moves code, so that a review can see that nothing else changed. Proof: no test is changed, the built `service.d.ts` has the same public methods, and the gate passes.

Not in it: building the names of the tables from `TABLE_PREFIX`, which the audit suggests on the way. Released migrations fix these names, so the prefix cannot change, and 105 changed lines of SQL would hide among those that only move.

### D34. The admin's stylesheet in files by screen

`storefront.css` becomes one file for each screen or shared part, put together by `studio-styles.tsx` in the order that the rules have now. Then the selectors that no component names go. Proof: before that removal, the text of all files together is the same as before; after it, the browser tests pass.

The long components of the audit's C1 are split when a deliverable next changes them, as the audit says.

### Settled without a deliverable

- **The preview token in the frame's address (S4)** stays, and the guide for developers says what it means for the host's logs. The audit's other way, a page that fetches the draft in the browser, does not fit a storefront that renders on its server, as the example does. It also would not cover the preview in a tab of its own, where no editor can send a token ([0009](../adr/0009-live-preview.md)).

## Later

- "Used on these pages" on a product, from the table of D28
- A page tree with parents, in place of typed addresses with slashes
- Content in Medusa's store search
- Blocks nested inside other blocks
- The admin in other languages, when a store's editors need one (U2 of the audit)
- A captcha for forms that the plugin brings itself, if the limit and the hook are not enough
- Anonymous usage telemetry that a store can switch off, and that respects Medusa's own `MEDUSA_DISABLE_TELEMETRY`
- A link "Using this in a store? Tell us" in the README
