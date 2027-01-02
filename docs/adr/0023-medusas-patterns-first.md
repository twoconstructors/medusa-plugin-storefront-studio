# 0023. Medusa's patterns first

- Status: accepted
- Date: 2027-01-01
- Supersedes: none

## Context

The categories of a post were first a list of ids in the post's own row ([0022](0022-the-blog.md)). It was simpler, but not how Medusa stores such a relation, and the owner had it changed to a join table. The owner then asked for this as a general rule: where Medusa has a pattern for a relation, a workflow or a feature, the plugin follows it, unless there is a clear objection.

## Decision

**Look first, then build.** The plan of a deliverable says for each new relation, workflow, route and screen how Medusa does it, and where that was seen: in Medusa's own modules, its documentation or its `building-with-medusa` skill. When Medusa has several ways, the plan takes the one for the closest case.

**An exception has a reason that someone can check,** such as a limit of Medusa that was found by testing, a rule of an earlier record, or a break for stores that use the plugin. "It is simpler" is not one. The plan lists it under "Decisions", and a record keeps it when it is expensive to change later.

**Following a pattern does not mean building more.** What nobody asked for is still left out, also where Medusa has it.

**The patterns that come up most:**

| For | Medusa's way |
| --- | --- |
| Records of one module that belong together | A relation of the data models, and a join table for many to many, with a model of its own when it has more columns |
| Records of two modules | A module link |
| One record of another module | A column with its id, such as `sales_channel_id` on a cart |
| A row that can name any kind of record | Two columns, `reference` and `reference_id`, as in translations |
| A change | A workflow whose steps can be undone, run by the route |
| A start and an end | `starts_at` and `ends_at`, as on price lists and campaigns |
| Something that happens later or again | A scheduled job that runs a workflow and is safe to run twice |
| Telling an admin that something in the background is done or has failed | A notification in the channel `feed` with the template `admin-ui` |
| A file with many rows | Upload, a summary, a confirmation, and then a notification, as for products |

**The exceptions so far** stay as they are:

| Exception | Reason |
| --- | --- |
| Locks are taken in PostgreSQL, not with the Locking Module | Its default provider locks within one process ([0003](0003-publishing.md)) |
| Rows are deleted for good, not hidden | The owner's choice: hidden rows are out of an editor's reach ([0002](0002-entries-drafts-and-versions.md)) |
| `entry_id` is a column without a relation or a foreign key, except in the two join tables (D39) | The tables of a store's own blocks are in another module ([0002](0002-entries-drafts-and-versions.md), [0012](0012-custom-blocks.md)) |
| The sales channels of an entry are rows of our own table, not a module link | They go live in the one transaction of a publish, which a link's table is not part of ([0003](0003-publishing.md), [0006](0006-sales-channels-and-placements.md)) |
| The products that a live block names, the plugin's or a store's, get a join table of our own, not a module link (D28) | The same: they go live in the transaction of a publish |
| The newest version on npm is kept in the server's memory, not with the Caching Module (D27) | That module is off unless a store turns it on, so most stores would ask npm each time |
| The lists of redirects and form messages take `fields=id`, and refuse any other value of Medusa's `fields` (D31) | The answers of the content API have fixed shapes ([0005](0005-the-content-api.md)). This is the one other shape, for selecting up to 10,000 rows |
| A draft and a version are one JSON document | They are snapshots, which nothing joins ([0002](0002-entries-drafts-and-versions.md)) |

Amended 2027-01-02: the exception for `inTransaction_` of the service (D33) is gone. It saved lines and nothing else, so the service has a protected method for each action, as Medusa's Order module does.

Amended 2027-01-02 (D39): the two join tables, of posts in categories and of products in entries, have relations of the data models, in place of foreign keys by hand. The service's methods have Medusa's names: `retrieve…` fails when there is none, `list…` returns an array and `listAndCount…` a page with the number on all pages. `find…` is for where nothing is an ordinary answer, and what is more than a write of rows has a name of its own. New exception: the methods that Medusa generates for writing rows are refused, because a row of a draft, a version or a live table is right only together with others.

Amended 2027-01-02 (D43): `DraftStore` in place of Medusa's form library had no reason here (finding U6 of the review of 0.4.0). The owner chose the library for every form, so it is no exception: the library is there, and D44 and D51 move the forms to it.

## Consequences

- A plan takes a little longer, and a reviewer can check it against Medusa.
- Who knows Medusa finds their way in the plugin.
- When Medusa changes a pattern, the plugin does not have to follow at once. The next deliverable that touches the place looks again.

## Alternatives

- Only a line in `CLAUDE.md`: declined, because the exceptions and their reasons need a place.
- Changing the exceptions above now: not proposed, because each has a reason that still holds.
