# 0012. Custom blocks

- Status: accepted
- Date: 2026-12-26
- Supersedes: none

## Context

A store needs blocks that the plugin does not ship, without forking it or writing admin code. Once stores import the helpers, their names and options are expensive to change. A store's block has its table in a module of the store, which the plugin does not own, and [0003](0003-publishing.md) promises that a visitor never sees half a publish. Definitions also change after content was made with them, and [0002](0002-entries-drafts-and-versions.md) left open what happens to such content.

## Decision

**A block of a store is a model in a module of the store, and a definition in the plugin's options.** The helpers come from one entry point, `medusa-plugin-storefront-studio/blocks`:

```ts
// src/modules/blocks/models/testimonial.ts
export const Testimonial = model
  .define("testimonial", {
    ...blockColumns("testi"),
    quote: model.text().translatable(),
    photo: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])

// medusa-config.ts, in the plugin's options
blocks: [
  defineBlock({
    type: "testimonial",
    label: "Testimonial",
    description: "A quote with a name and photo",
    module: "blocks",
    model: Testimonial,
    fields: { quote: field.textarea({ required: true }), photo: field.image() },
  }),
],
disabledBlocks: ["call_to_action"],
```

`defineBlock` takes `type`, `label`, `description`, `module`, `model`, `fields` and `together`. `field` has every kind that the plugin's own blocks use. A list takes the model of its items, which has `itemColumns(prefix)` and is in the same module. The models are the store's, so their names do not start with `StorefrontStudio`. The entry point loads neither the plugin's service nor its screens, because the store's Medusa config imports it.

**The plugin's own blocks and a store's are one registry.** Everything that works from definitions reads that registry: checks, live rows, translations, images, products, the preview, the Store API and the admin API. No code asks whether a block is the plugin's own, except for its picture in the editor.

**A wrong definition stops the start,** and the error names the option and what is wrong with it: a type that is malformed, there twice or one of the plugin's own; a field without a column, or whose column does not fit its kind; an id prefix or a model name that a model of the plugin or of another block has; a module that the store's config does not have; and a module with a database of its own. A type of the plugin's own is refused also when that block is switched off, because stored pages would be read with the wrong fields.

What that means in detail, amended 2026-12-26 (D10.2):

- **A column fits** when it is `model.text()` for a text, textarea, rich text, image, link, select or collection, `model.array()` for products, `model.number()` for a number and `model.boolean()` for a boolean. It can be `nullable()`. Whether the column of a text, a textarea, a rich text, an image or a link is `translatable()` is the store's choice; the column of any other kind cannot be.
- **An id prefix** has only lower-case letters and digits, because Medusa's cache reads it up to the first underscore.
- **Names and prefixes that clash:** Medusa's cache has one list of id prefixes for all modules, and its translations one of model names. A model with the name or the prefix of one of the plugin's models, or of another block or list, stops the start. One that clashes with a model of Medusa or of any other module does not: Medusa collects those only after it has created every service. It is logged as an error when the application starts, and names both models. A module that is not queryable, or that does not tell Medusa its prefixes, is not seen, so the developer has to choose names and prefixes that nothing else in the store has, and to look in the log.
- **A field's name** is in snake case and is not a column that every block, item or model has, such as `rank` or `created_at`, nor `constructor`, which every object in JavaScript has.
- **A column without a field** has to be `nullable()` or have a `default()`, or the database would refuse every publish. For the same reason, a relation that has the other row's id in this table has to be `nullable()`.
- **These are refused too:** a key that a block does not have, such as a misspelt `together`, a select without options, a number whose default is out of its range, an `onlyWhen` with a value that the other field cannot have, and a group in `together` with fewer than two fields that can be empty.

Amended 2026-12-26 (D10.3). A model that the named module does not have, a block's or a list's, stops the start too. It has to be in two places: among the models that the module's service was made with, `MedusaService({ … })`, and in a file directly in the module's folder `models`, because Medusa makes the service that writes a table only for the models it finds there. It skips `index.*` and subfolders. Without that service, no live page could be read or published, whichever blocks it has. The plugin's module checks both in a loader, which can wait for a file, and an error in it stops the start as one in a constructor does. A module that brings its own `connectionLoader` or `containerLoader` does not use the folder: for it, a missing service is logged as an error when the application starts, and named again when a page is read or published.

**A store's rows are written in the plugin's transaction.** Medusa's modules share one database connection. The service takes a fresh manager of the other module, gives it the context of the open transaction and writes with that module's internal services. It flushes that manager before the transaction ends. Reading works in the same way, so an answer is still of one snapshot. This was tried on Medusa 2.25.1 on 2026-12-26: both modules commit and roll back together, a read has one snapshot, and the model events of both are collected, each with the name of its own module. Medusa does not document it, so a test holds each of these.

Amended 2026-12-26 (D10.3). The fresh manager also needs listeners for events of its own. The managers of a module share them, and Medusa adds one only when there is none, so the first publish would leave its own there, and the events of all later writes, the store's too, would go to a publish that is over. In a store that is built as a bundle, the other module's service can be a stand-in until one of its methods is called, so the plugin calls one that does nothing first.

**A block that is switched off** cannot be added any more. `disabledBlocks` names it, the plugin's own or the store's. A save refuses a new one with the code `disabled_block`. One that the stored draft has stays: it can be changed, moved and published, and it stays live. Restoring a version and duplicating a page keep it too. `GET /admin/content/definitions` still returns it, with `is_enabled: false`, because the editor needs its form.

**Content that no longer matches its definition is kept, not dropped.** A save accepts what the stored draft already has, unchanged and in the same block, and warns about it. The same content is refused when it is new. For a restore, the version counts as stored.

| What changed | A save | A publish | The Store API |
| --- | --- | --- | --- |
| The type of a block is gone | keeps the block, warns `unknown_block` | refuses, `unknown_block` | leaves the block out |
| A field is gone | keeps the value, warns `unknown_field` | goes through without it; the draft keeps it | leaves the field out |
| A value does not pass its field's check | keeps it, warns with the check's code | refuses, with that code | returns the empty form |

The same holds for the items of a list and for translations. A copy of a page leaves out the blocks whose type is gone, because the plugin cannot give them ids that fit a table.

What that means in detail, amended 2026-12-26 (D10.4):

- **"Unchanged"** compares with the draft of the revision that a save names, so a stale save gets the conflict and not these problems. A block is the same one when it has the same id and type, and an item when it is in the same list of the same block too. An item with such a value that moves to another block is refused, until the value is put right or taken out.
- **An id** stays where it is stored, also when the block or the list has another id prefix or another model now: a block's under the same type, an item's in the same list of the same block. A save, a restore and a publish keep it, and the live row gets it. Anywhere else, only an id with the prefix of now is taken ([0003](0003-publishing.md)). With another model, translations are not covered: the row in Medusa with the block's texts keeps the name of the old model, and Medusa hides a text whose field that one did not have. Visitors then get the original, and the next publish is refused with `changed_in_medusa`. A block that needs another table should be a new type.
- **A field that is gone** is compared as a whole, a list with all its items. In a block whose type is gone, everything is: its fields, translations and `locales`. It can be moved and removed.
- **A field that is of another kind now** is one whose value does not pass, with a list's `invalid_type` where it was no list or is none any more. A translation of a field whose column is not translatable any more is `not_translatable`.
- **A translation** is compared without its `replaces`, which a publish uses up. The `original` that it was made from can be of the time before the definition changed. Nobody sees it, so one that does not pass is kept without a warning when it is the stored one or the current original, and stops no publish.
- **A warning** has the path and the code of the error that a publish gives. Only `unknown_field` has none, because that publish goes through.
- **A copy** also leaves out a list whose field is gone or is no list any more: its items could not get ids either. Everything else that no longer matches is copied.
- **A new block** is one that the stored draft does not have. So a switched-off block that was removed and saved cannot be brought back, except by restoring a version, and an undo cannot either. Amended 2026-12-27 (D11.3).
- **When the definition comes back,** what was kept works again, and the Store API returns the live rows again as the last publish that had the definition left them, also when the block was removed and the page published since. So content that was taken down is public again, without a publish, until the page is published with the definition. The plugin cannot prevent it: it does not reach the table while the definition is gone, and nothing marks the rows. The same goes for a value that was taken out of a field while that was gone. The guide says what to do. A publish without a field leaves its translation in Medusa too. So if the page was published in between, that text is listed as edited in Medusa, and a draft that has another one by then has to choose ([0007](0007-languages-and-translations.md)). When the model was gone at a start too, Medusa has switched its translations off, and does not switch them on again when it is back. Visitors then get the original in every language until someone switches them on in Medusa's translation settings. Amended 2026-12-26 (D10.5).

**In the editor,** nothing of this has to be found out by a refused publish. Amended 2026-12-26 (D10.5):

- **A block whose type is gone** says so in its row, and is one thing to fix. It can be moved and removed, and opened to copy what is in it. Nothing of it can be edited.
- **A field that is gone** is named below the others, by a label that is made from its name, with its original and its translations to copy and one way to take all of it out. One that is empty is not named: there is nothing to copy, and it stops nothing.
- **A value that does not fit** is marked at its field before a publish, as long as it is as it was stored. The text is the one for the code that a publish gives: the admin's own where it has one, such as for `invalid_type` and `invalid_rich_text`, and otherwise the check's message. When the control of the field cannot show it, such as a text in a switch, it stands above the control, which is empty. A new value replaces it. The forms take the check of a value from `definitions/fields.ts`, as the server does. What that file does not decide, the admin decides once more: whether a list is one and is not too long, in `misfits.ts`, and whether a block's type is gone or a field with a translation is not translatable any more, in `leftovers.ts`. Whoever changes one of these on the server changes it there too.
- **All of it is in the form of the original,** also the translations of a field that is the same in every language now, and those that do not fit in a language that the store does not have any more. A translation that does not fit in one of the store's languages is in that language.
- **Undo does not bring it back,** because the server takes it only where it is stored. Whoever takes it out, or removes a block or an item that has some of it or is switched off, is asked first, even when the block is empty. The question says that neither this nor what was changed before can be undone, and the list of changes starts again ([0008](0008-admin-screens.md)). So does the list, without a question, when a new value replaces one that does not fit: that is what the field asks for, and the old one is there to copy until then. The same goes for a translation that fits but whose `original` does not: "Still correct", or typing on in it, gives it the current original, and the server would not take the old one back. Which content this is, `outdated.ts` decides from the stored draft, with the checks above. Amended 2026-12-27 (D11.3).
- **Duplicate leaves out** what no longer matches, because the server refuses it in a new block. A field that is still there gets the value of a new block in place of one that does not fit, and a translation loses an `original` that does not fit, so that a text counts as out of date. What was only just typed and does not fit is not from before: the copy has it too, with its error. A block whose type is gone or switched off cannot be duplicated, and its menu says why.

## Consequences

- A store adds a block with a model, a migration and a definition. It gets checks, translations, versions, preview, the editor and the Store API without more code.
- The plugin cannot reach a table whose definition is gone. Its rows stay there, also when the page is deleted. The guide tells a developer to switch a block off first, take it off the pages, publish them, and only then remove the definition.
- An image that only a block of a type that is gone names does not count as used, and neither does one that only a field that is gone names. So it can be deleted for good, although the draft keeps its id ([0011](0011-media-library.md)). Amended 2026-12-26 (D10.4).
- Medusa saves the translatable fields of a table once. A store that adds one to a block later needs a migration script, which the guide shows.
- An upgrade of Medusa can break the shared transaction; the tests notice it.
- `defineContentType`, for the second release, can use the same registry and transaction.

## Alternatives

- Writing a store's blocks in a later step of the publish, with a compensation: declined by the owner; a visitor could see half a page.
- Exporting the helpers from the package's root: declined by the owner; a name for each purpose leaves room for others.
- Custom blocks without lists at first: declined by the owner; the kind exists already.
- Hiding a block that is switched off from live pages: declined by the owner; one line in a config would change published pages.
- A store's block with the type of a shipped one: declined by the owner; stored content has the other one's fields and ids.
- Dropping what does not match in a save: declined by the owner; editors would lose content without being told.

## Rules

- **Block registry.** Read block definitions from the one registry that has the plugin's own and the store's, and never fix a list of blocks when a file is loaded. Do not ask whose a block is, except for its picture.
- **Custom block API.** Export what a store needs to define a block from `medusa-plugin-storefront-studio/blocks` only, and load no service and no screen there. Add options; do not rename or remove them. Refuse a wrong definition at the start, and name it.
- **Store's tables.** Read and write a store's block tables only inside the plugin's transaction, with a fresh manager of that module that has the transaction's context and an event manager of its own, and flush it before the commit. (with: 0003)
- **Switched-off blocks.** Refuse a new block of a type in `disabledBlocks` with `disabled_block`, and treat one that the stored draft has like any other.
- **Content without a definition.** Keep what the stored draft has and its definition no longer allows, warn about it on a save, and refuse the same when it is new. A publish refuses it too, except a field that is gone, which it leaves out. The editor shows it, to copy, replace or take out. (with: 0002)
