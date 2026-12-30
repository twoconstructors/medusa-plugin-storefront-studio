# 0007. Languages and translations

- Status: accepted
- Date: 2026-12-23
- Supersedes: none

## Context

Storefronts serve pages in several languages. Medusa has a Translation Module and a list of the store's languages, and the live columns are `translatable()` already ([0002](0002-entries-drafts-and-versions.md)). But that module has no drafts, its own screen writes to live content without the plugin's checks, and it goes on serving a language that the store has removed. How translations are stored in drafts, and how storefronts read them, is expensive to change later.

## Decision

**The languages are Medusa's.** The plugin serves the languages in the store's `supported_locales`, read again for every request. Codes are normalised as Medusa does. The text in an entry's own fields is the original. Two options exist: `defaultLocale`, the code of the language that the original is in, and `extraLocales`, a list of `{ code, name }` that the plugin adds to Medusa's list of languages when the server starts. A malformed option stops the start with a message that names it. Taking a language out of `extraLocales` does not remove it from Medusa, and one that is in Medusa's list already keeps its name there. Amended 2026-12-23 (D3.1).

**A draft carries its translations where the original is:**

```json
{
  "title": "About us", "slug": "about-us", "fields": { "seo_title": "About" },
  "translations": {
    "de-DE": {
      "is_enabled": true,
      "slug": "ueber-uns",
      "title": { "value": "Über uns", "original": "About us" },
      "fields": { "seo_title": { "value": "Über", "original": "About" } }
    }
  },
  "blocks": [{
    "type": "hero", "locales": null, "fields": { "heading": "Hello" },
    "translations": { "de-DE": { "heading": { "value": "Hallo", "original": "Hello" } } }
  }]
}
```

An item of a list ([0004](0004-block-and-field-definitions.md)) has its `translations` as a block does, at `blocks.<block id>.fields.<list>.<item id>.translations.<language>.<field>`, and no `locales`: it is shown wherever its block is. The list itself has none, so its items and their order are the same in every language. What this record says of the texts of a block, also about counting, falling back, edits and removed rows, holds for those of its items. Amended 2026-12-26 (D9.2). It holds for the items of a list in a content type too, at `fields.<list>.<item id>.translations.<language>.<field>`. Amended 2026-12-29 (D13.1).

They are saved, versioned, restored and duplicated with the rest, except for `replaces` (below), which a copy and a restored version leave out: it was a decision about the text that Medusa had then. Amended 2026-12-23 (D3.3). Content stored without the key has none. A copy gets a free address in each language that has one of its own. Its title changes too, so a translation of the title that was up to date gets the new title as its `original`, and stays up to date. Amended 2026-12-23 (D3.1).

`original` is the wording that the translation was made from. When it differs from the current original, the translation is out of date. When it is left out, the server fills in the current one. The editor always sends it, also for "Still correct": the original as it is on the screen, or as it is stored while the server refuses that one. Amended 2026-12-25 (D7.3).

**How far a language is.** The texts that count are the title and every translatable field of the kind text, textarea or rich text whose original is filled in. The title of a menu is a name for editors and does not count. Amended 2026-12-29 (D14.1). Links, images and addresses do not, and neither does a block that is not shown in the language. A text is missing without a translation, and out of date as above. A language is ready when nothing is missing or out of date, and not started when it has texts and none is translated. One function, `countTexts`, counts for the server and for the editor. The table `storefront_studio_entry_translation` has the counts of the draft, for lists: a row for each language that the draft names, in the translations of the entry, of a block or of an item of a list, or in a block's `locales`, and one with a `null` locale for all others, so that a language which the store adds later has counts at once. At most 200 languages of a draft have a row, those of the entry's own `translations` first; one beyond that, which only blocks and the items of lists can name, gets the counts of a language that is not named. Amended 2026-12-29 (D13.1). The rows are written in the transaction that writes the draft, also when a save is undone, and a script counted the drafts from before there was the table. Amended 2026-12-25 (D7.1).

**Checks.** A translation passes the same check as its field. An empty value is a missing translation, and is stored only beside `replaces`, to remove a text that was edited in Medusa. Amended 2026-12-23 (D3.3). Publishing requires no translation. Refused as `invalid_content`, on a save and on a publish:

- `not_translatable`: a translation of a field whose column is not translatable.
- `invalid_locale`: a key, or a text in a block's `locales`, that is not a language code. A code has one to three parts and at most 35 characters; Medusa does not normalise a longer one, so one language could be there twice.
- `duplicate_locale`: one language twice in `translations`. Twice in a block's `locales` counts once.
- `too_many_locales`: more than 200 languages in one `translations`.
- `too_large`, on a save, a create and a restore only: a draft of more than 4.5 MB as it is stored, with the originals that the server fills in. The body of a save can be 5 MB, so a client can send back the draft that it was given.

Warnings on a save, also for a block's `locales`, and what was sent is kept:

- `unknown_locale`: a language that the store does not have.
- `original_locale`: the language that is `defaultLocale`.

Amended 2026-12-23 (D3.1). A stored translation that its field no longer allows is kept with a warning too, and one of a field that is gone is left out by a publish ([0012](0012-custom-blocks.md)). An `original` that does not pass its field's check is refused only by a create or a save, and only when it is neither the stored one nor the current original. A publish accepts it: it is compared and never shown, and can be from before the field changed. Amended 2026-12-26 (D10.4).

**A page is live in every language** unless `is_enabled` is `false` for it; a language without an entry in `translations` is on. Whatever is missing falls back to the original, field by field. The original is always live.

**One address per language.** `slug` is the address in that language; an empty one means the original's. Within a language, two live entries of one type that share a channel cannot have the same address. A language that is switched off, or that the store has removed, keeps its addresses reserved. An address in the language that is `defaultLocale` is checked and reserved like any other, although it is never served, because the option can change without a publish. The addresses are in `storefront_studio_entry_locale`, written with the live tables. The lock stays on type and slug, taken for every address that the entry has or gets ([0003](0003-publishing.md)). An address that is taken has the code `slug_in_use`, as a warning on a save and an error on a publish: at `slug` when both have it as their original, and at `translations.<language>.slug` in every other case. That is also the path when the language has no address of its own and the original's is taken there, because an address of its own solves it. Amended 2026-12-23 (D3.2).

**Blocks in chosen languages.** A block's `locales` is `null` for all languages, or a list of codes in which `"original"` stands for the original. In the editor, the tick that completes all that can be chosen stores `null`, and the last tick cannot be taken away. Until then, a language that the store has removed stays in the list. When the list has all that can be chosen only because the store removed a language, it stays stored as it is, so a language that is added later is left out. The block's row says nothing about it, because the block is shown everywhere now. Amended 2026-12-27 (D11.2).

**Publishing writes translations to Medusa** in a step after the plugin's own transaction, through the Translation Module's service. It runs while the entry's row is locked and writes only when the entry has not changed since that transaction, so that two publishes cannot mix. It writes the texts of every language in the draft, also of one that is off or that the store does not have. A text that was removed is written as `""`, because Medusa merges. The translations of rows that are gone are deleted for good.

`texts_version_id` on the entry's row names the version whose texts Medusa has. When two publishes overlap, the first leaves its texts to the second, and this is how the second, and the list of edits, know that Medusa still has older ones. Undoing the second writes the texts of the first.

The compensation puts the earlier texts back and undoes the live rows in the same transaction, under the same conditions, because which texts are right depends on whether the page can go back. It leaves a text that was edited in Medusa since. When Medusa fails during an undo, the page is still put back, and the log names the entry.

Unpublishing deletes the entry's translations from Medusa, also those edited there, and can be undone. Deleting an entry removes them before the entry itself, in the same step and under the entry's lock, so that no publish can add new ones in between; when the entry cannot be deleted, they are put back. Amended 2026-12-23 (D3.3). The alt texts of images are not an entry's, and [0011](0011-media-library.md) says when they are written. Amended 2026-12-25 (D8.2).

**Edits made in Medusa's screen** are live texts that differ from the last published version, or from the one before it while a publish has not written its texts yet. Fields switched off in Medusa's settings are left out: they are not listed and refuse nothing, but an edit of such a field is not overwritten either, and is listed when the field is switched on again. Texts under a language code that a draft cannot have are left out too, and stay as they are. So is a title that someone gives an entry that describes a product: it has none of its own, so no draft could settle it ([0013](0013-product-descriptions.md)). Amended 2026-12-28 (D12.1). The same goes for a set of settings ([0014](0014-site-settings.md)). Amended 2026-12-29 (D13.1). The admin entry lists them as `medusa_edits`, each `{ path, locale, published, medusa }`, where `""` is a text that is missing. Every answer with one entry has the list, which is empty when the entry is not live, and `null` when Medusa's texts could not be read: the answer then does not fail, because the change that it reports is saved. A list of entries does not have it. Publishing refuses each one that the draft has not settled, with the code `changed_in_medusa` at its path. A draft settles it by having Medusa's text as its value, in the form that a draft stores, or by `replaces` beside `value`, with exactly the text in Medusa that it overwrites, also when that is broken or `""`. Removing the block settles its edits too, because its texts go with it. If Medusa's text changes again, `replaces` no longer matches. A publish that has written its texts uses `replaces` up: it has no effect for a revision that is live already, and the draft is returned without it from then on, so that the next revision, saved from that draft, does not overwrite a later edit. The stored draft and the version in the history keep it, and it is back when the publish is undone, and while the entry is offline, where it settles nothing. This does not cover a client that saves its own copy of the draft from before the publish: such a `replaces` looks like a new decision, and counts when Medusa has that text again. The edits are read again just before the write; a new one makes the publish fail and undo. The first publish of an entry that is offline checks no edits, because nothing of it is live. Amended 2026-12-23 (D3.3).

The editor settles an edit in the same two ways. "Keep the draft" leaves the translation as it is, also one that is out of date or missing, and adds `replaces`. "Use the live text" stores Medusa's text, in the form of a draft and as a translation of the current original, or removes the translation when Medusa has none; it cannot be used for a text that does not pass its field's check. When a text was settled before its field got the focus, whoever goes on typing there replaces Medusa's knowingly: the editor sends that as `replaces`, and does not ask again. An edit that was not settled then, or that a save finds out while someone types, stays open, also when what is typed is the same as Medusa's text for a moment. When a publish is refused with `changed_in_medusa`, the editor reads the entry again for its `medusa_edits`, and for nothing else of it. Amended 2026-12-25 (D7.5). An undo or a redo in the editor ([0008](0008-admin-screens.md)) can bring back a `replaces` that no publish has used up. After a publish that made the page live, the list of changes has none any more. Amended 2026-12-27 (D11.3).

**Store routes** take the language as Medusa's do: `?locale=` or the header `x-medusa-locale`. A language that the store does not have, and `defaultLocale`, give the original.

- `locale` on an entry is the language of the answer, or `null` for the original. An entry in a list has it too, and `alternates` as well. Amended 2026-12-23 (D3.4).
- `slug`, `title`, `fields` and blocks are in that language.
- `alternates` is `[{ locale, slug }]`: the original first, and then every live language that the store has, by code. The original's `locale` is `defaultLocale`, or `null` without it. It is the same in every language of the answer. Amended 2026-12-23 (D3.4).
- An address of another language gives the usual `404`, and so does an entry that is off in the language. The list leaves such an entry out.
- `/store/content/home` never disappears for a language: a homepage that is off there is returned in the original, with `locale: null`. At its own address and in the list, it follows the rule for every page. `/store/content/settings` does not disappear for a language either: a set that is off there is returned in the original, with `locale: null`. Amended 2026-12-29 (D13.3).

A translation that does not pass its field's check gives the original, and so does one of a field that is switched off in Medusa's settings. A translation of a text that is empty in the original is returned. The texts are read from Medusa after the live tables, outside their transaction; when that fails, the request fails, so that no storefront keeps the original as the translated page. Amended 2026-12-23 (D3.4).

**Events** of an entry add `locales`, a list of `{ locale, slug }` with `previous_slug` when it changed, for the addresses in other languages. It is always there, and has the languages with an address of their own and, after a publish, those that had one before: their `slug` is the original's now. A language at the original's address before and after is not in it; the event's own `slug` is its address. Languages that are off, or that the store has removed, are listed too, and so is the one that is `defaultLocale`, although its address is never served. Unpublishing and deleting list the addresses that were live. Amended 2026-12-23 (D3.2).

## Consequences

- A new language shows every page at once, in the original until it is translated.
- Medusa's translations are outside the plugin's transaction. For a moment during a publish or its undo, a visitor can get the new page with old translations.
- An edit made in Medusa between the last check and the write is overwritten; that module offers no lock for it.
- Unpublishing loses edits made in Medusa that the draft does not have. So does removing their block. Amended 2026-12-23 (D3.3).
- Writing the texts takes a second connection to the database while the first holds the entry's lock. So that many publishes at once cannot use up the connections, each server writes the texts of one entry or image at a time (amended 2026-12-25 (D8.2)), and lets at most three other changes to one entry wait for its lock. The next entry waits at most a minute for one that hangs. One case is left: undoing a publish holds the locks on the page's addresses while it writes, so about ten other pages that are published to one of these addresses in that moment, with a pool of ten connections, can make the undo wait until the pool gives up. The page is then put back, and the log says that its texts may be wrong. Amended 2026-12-23 (D3.3).
- When the server stops between the two transactions of a publish, the page is live with the texts it had before. Publishing it again writes them. When it stops after a delete has removed the texts and before the entry is deleted, the page stays live without translations, and the missing ones are listed as edits; a delete can be repeated, and a publish needs them settled. Amended 2026-12-23 (D3.3).
- A text cannot be empty in one language and filled in the original.
- An editor cannot take an address that a switched-off language of another page holds.
- A draft that was written without the plugin's service has no counts, or old ones, until its next save. Without counts, its `translation_status` is empty, and no value of the list's parameter `translations` finds it. Amended 2026-12-25 (D7.1).

## Alternatives

- One tree of translations keyed by block id: declined by the owner; a new block has no id yet, and a copy gets new ones.
- `original` always required: declined by the owner; it is more work for every client.
- Languages off until switched on: declined by the owner; a new language would hide every page in it.
- A `400` for a language that the store does not have: declined by the owner, to match Medusa's products.
- Serving a page at its original address in every language: declined by the owner; one page has one address in a language. It can be allowed later.
- A homepage that is off in a language as a `404`, or in the original on all routes: declined by the owner.
- Leaving the original out of `alternates` without `defaultLocale`: declined by the owner.
- `defaultLocale`'s code in a block's `locales`: declined by the owner; the option would be required.
- Settling Medusa's edits in the publish request, or leaving them live when the draft did not change the text: declined by the owner; the choice would be lost, or the history would not match what is live.

## Rules

- **Languages.** Read the store's `supported_locales` for each request and serve only those; anything else gets the original. Normalise codes as Medusa does, and never require `defaultLocale`.
- **Translations.** Keep a translation in the draft beside its original, as `{ value, original }`. Check it with its field's own check, treat an empty value as missing, and fall back to the original field by field. Never require one to publish. (with: 0004)
- **Translation counts.** Count missing and out-of-date texts only with `countTexts`. Every write of a draft writes its counts in the same transaction. (with: 0002)
- **Languages of an entry.** An entry is live in a language unless `is_enabled` is `false` there. A block's `locales` names the original as `"original"`.
- **Addresses per language.** Within a language, live entries of one type that share a channel never share an address, also when the language is off or removed. Check and lock every address of the entry, old and new. (with: 0003, 0006)
- **Writing to Medusa.** Write an entry's translations only in a step of a publish, an unpublish or a delete that puts the old ones back when it fails, through the Translation Module's service, under the entry's row lock and only if the entry has not changed since; one entry or image at a time on each server. Keep `texts_version_id` the version whose texts Medusa has. Remove a text by writing `""`. Remove the translations of deleted rows. (with: 0003)
- **Medusa's edits.** Never overwrite a text that was edited in Medusa's screen unless the draft has that text or names it in `replaces`, which one publish uses up; refuse the publish with `changed_in_medusa`. Not refused are the texts of a removed block or list item, which go with it, an entry that is offline, which has no edits, an edit in a field that is switched off in Medusa, which is kept, and a title for an entry of a type without one, which is ignored.
