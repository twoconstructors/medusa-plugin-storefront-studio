# 0003. Publishing

- Status: accepted
- Date: 2026-12-22
- Supersedes: none

## Context

Publishing moves a draft into several live tables at once. A visitor must never see half of it, two servers must not give two pages of one channel one address, and two editors must not overwrite each other. Medusa's default lock covers one process only. Later, publishing also writes to a module the plugin does not own, Medusa's Translation Module, which one database transaction cannot cover. A store's block modules can be in the plugin's transaction ([0012](0012-custom-blocks.md)). Amended 2026-12-26 (D10.2).

## Decision

**Saving and publishing name a revision.** Both send the draft revision they are based on. When it is not the current one, nothing is written and the caller gets a conflict that says who saved last and when ([0005](0005-the-content-api.md)). The comparison and the write are one statement or run under the draft row's lock. A revision number is never used twice: undoing a save puts the old content back as a new revision, so a published entry shows as changed after it. Amended 2026-12-22 (D1.3).

**One transaction for the plugin's own tables.** The module's service publishes in a single transaction:

1. lock the entry's row, so that two publishes of one entry run one after the other;
2. take `pg_advisory_xact_lock` on the entry type and slug, for every address that the entry has or gets in any language ([0007](0007-languages-and-translations.md)); amended 2026-12-23 (D3.2);
3. refuse an address when another live entry of the same type has it in the same language and in one of the entry's channels ([0006](0006-sales-channels-and-placements.md)); amended 2026-12-23 (D2.1), 2026-12-23 (D3.2);
4. write the entry, its channels, its languages, its type's fields and its blocks, a store's own included ([0012](0012-custom-blocks.md)); amended 2026-12-23 (D3.2), 2026-12-26 (D10.3);
5. add the published version.

Unpublishing, deleting and undoing run under the same locks. When an operation needs several slug locks, it takes them in sorted order.

**A workflow around it.** `storefrontStudioPublishEntryWorkflow` checks the content, runs the hook `validate`, calls that transaction and emits the event last. The transaction's step returns the previous live state, and its compensation puts that back and removes the new version. Writes to other modules are later steps of the same workflow, each with a compensation of its own. The step that writes the translations to Medusa undoes both itself, the live rows and the texts, and the transaction's own compensation then finds nothing left to do ([0007](0007-languages-and-translations.md)). Amended 2026-12-23 (D1 ship). Amended 2026-12-23 (D3.3).

**When something changed in between,** the compensation does less. An entry that was published, unpublished or deleted since is left as it is, and so is one with a placement that the old state does not cover ([0006](0006-sales-channels-and-placements.md)). The placement of settings does not count for this: it is there before the first publish. Amended 2026-12-29 (D13.1). When another entry has taken one of the old addresses, in its language and in one of the old channels, also one that the failed publish had dropped, the entry goes offline in every language, with its draft and earlier history intact, and the log says so, because two live pages of one channel must not share an address in a language ([0007](0007-languages-and-translations.md)). The `updated_at` of the entry's row tells whether it was published or unpublished: each of these moves it, also when it is undone, and so do writing a publish's translations to Medusa and unpublishing an entry that is already offline, which has no other effect. A placement does not move it, so a workflow that publishes an entry, places it and then fails undoes both. An overlap of publishes is not covered: when two overlap and both fail later, the first is left alone because of the second, and undoing the second puts back what it found: the first one's version, which is then live although its publish reported an error. Amended 2026-12-22 (D1.4). Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D2.3). Amended 2026-12-23 (D3.2). Amended 2026-12-23 (D3.3).

**Blocks keep their ids.** The server gives a block its id when it is first saved in a draft. Publishing updates the rows whose ids are still there, inserts new ones and deletes the rest, because translations and form submissions point to those ids. A draft may bring back an id that an undo removed; an id that belongs to another entry is refused. So is an id without the prefix of its block type's table, also when a stored block changes its type, and every id sent when an entry is created. Duplicating gives every block a new id. Amended 2026-12-22 (D1.3). All of this holds for the items of a list too, whose ids have the prefix of the list's table; an item keeps its id also when it moves to another block of the same type. One id cannot be twice in a draft, for blocks and items together. Amended 2026-12-26 (D9.2). An id that is stored in the same place stays without that prefix, because the definition can be gone, or can have another prefix or model since ([0012](0012-custom-blocks.md)): that of a block under the same type, and that of an item in the same list of the same block. In a restore, the version is what is stored. Amended 2026-12-26 (D10.4). The items of a list in a content type follow the same rules. Amended 2026-12-29 (D13.1).

**Checks.** A draft save refuses content of the wrong shape, such as an unknown block type, an unsafe link or a malformed slug, but accepts missing required fields and only warns about an address in use, an empty list of channels, a channel that does not exist and what [0007](0007-languages-and-translations.md) says of languages. Publishing also requires every required field, a free address in each language, channels that exist and that no text edited in Medusa is overwritten unseen ([0007](0007-languages-and-translations.md)), and reports all problems at once. Amended 2026-12-23 (D3.3). Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D3.1). Amended 2026-12-23 (D3.2). What the stored draft has already and its definition no longer allows is not refused by a save, but kept with a warning ([0012](0012-custom-blocks.md)). That depends on the stored draft, so a save compares the revision before it checks the content, and again under the lock. A new block of a type that is switched off is refused. Amended 2026-12-26 (D10.4).

Publishing also refuses channels that leave out one of the entry's placements ([0006](0006-sales-channels-and-placements.md)). Amended 2026-12-23 (D2.3). It refuses an image that does not exist too, which a save only warns about. So it does with a product and a collection, where the block uses them ([0004](0004-block-and-field-definitions.md)). They are looked up once, before the publish takes its locks: Medusa can delete them at any time after it as well. Amended 2026-12-26 (D9.5). Every write of a version also locks the images that it names, before its other locks, and writes which ones they are ([0011](0011-media-library.md)). Amended 2026-12-25 (D8.3).

**Unpublishing** removes the live rows and frees the addresses, and keeps the draft and the history. A live entry that is placed cannot be unpublished, and a placed one cannot be deleted, live or not. Amended 2026-12-23 (D2.3). Amended 2026-12-23 (D3.2). A set of settings cannot be unpublished at all, and only the default one cannot be deleted ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.1). **Restoring** a version copies it into the draft as a normal save, with a revision check, and leaves the live page as it is.

**Deleting has no compensation,** because it is permanent. It is the last step that writes, and a workflow that includes it does what can fail before it. The same step removes the entry's translations from Medusa, before the entry ([0007](0007-languages-and-translations.md)). Amended 2026-12-22 (D1.4). Amended 2026-12-23 (D3.3).

**Writes emit Medusa's own model events.** Rows are written with the module's internal services, inside public service methods that carry `@EmitEvents()`. The generated methods are for reading and for code outside a transaction: inside one, each emits the events collected so far before the commit. A version's `content` is written with the internal service's `upsert`, because an update merges it into the stored one. Amended 2026-12-22 (D1.3, D1.4).

## Consequences

- A failed publish leaves the live page as it was, unless something changed in between: when another entry has taken one of the old addresses, in its language and in one of the page's old channels, the page goes offline. Amended 2026-12-22 (D1.4). Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D3.2).
- Concurrent publishes of one address in one language by entries that share a channel have one winner, on any number of servers. Amended 2026-12-23 (D2.1). Amended 2026-12-23 (D3.2).
- Every new kind of write to a live table has to go through the same service path and its locks.
- The compensation is code that runs rarely, so it needs a test that makes a later step fail.
- A publish takes a lock for each address in each language, old and new: usually a handful. Amended 2026-12-23 (D3.2).

## Alternatives

- Medusa's Locking Module: declined, because its default provider locks within one process.
- A unique index on type and slug alone: declined, because the rule spans sales channels, which an index on one table cannot express.
- One workflow step per table: declined, because visitors could read the page between two steps.
- Deleting and inserting all blocks on each publish: declined, because their ids would change.

## Rules

- **Revisions.** Every change to a draft, and every publish, carries the revision it is based on; a stale one changes nothing and is answered with our own 409. No revision number is used twice, not even by an undo. (with: 0002)
- **Live writes.** Write live tables only in the service's transaction, under the entry's row lock and `pg_advisory_xact_lock` on type and slug, several locks in sorted order. Never use Medusa's Locking Module for this.
- **Writing rows.** Write rows with the module's internal services inside a public method with `@EmitEvents()`, never with raw SQL. Do not call a generated method after a write in the same transaction: it emits the events before the commit. Write a version's `content` with `upsert`, because an update merges it.
- **Compensation.** Each publish step that writes has a compensation that restores the previous live state, and a test that makes a later step fail. It leaves alone what was changed since, and never gives two live entries that share a channel one address in a language. (with: 0007)
- **Block ids.** A block, and an item of a list, keeps its id across saves, moves and publishes; only a duplicate gets new ones. The server gives the id, with the prefix of its own table, and refuses any other.
- **When to check.** A draft save refuses a wrong shape; required fields, free addresses, and channels, images, products and collections that exist are checked on publish, which reports every problem at once. (with: 0011)
