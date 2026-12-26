# 0011. Media library

- Status: accepted
- Date: 2026-12-25
- Supersedes: none

## Context

Blocks and pages have had image fields since D1, which hold the id of an image that could not exist yet ([0004](0004-block-and-field-definitions.md)). Medusa's File Module stores and deletes files but cannot list them, and its upload route does not check what a file is. Storefronts will read the form of an image, and other code the routes and the event, so these are expensive to change. With Medusa's local storage, an uploaded file opens on the admin's own address, so a script in an SVG could act as the admin who is signed in there.

## Decision

**The library is a table of the plugin,** `storefront_studio_image`: `file_id`, `url`, `name`, `type`, `size`, `width`, `height`, `alt`, `created_by`. The file itself is in Medusa's File Module, with public access. An image belongs to no entry and has no draft: a change to it is live when it is saved.

**The server decides what a file is** from its bytes, never from its name or the type that was sent. JPG, PNG, WebP, GIF and SVG are accepted, up to 20 MB. The width and height are those that a browser shows, so a rotation stored in a JPG counts; they are `null`, both of them, for an SVG that does not state them. A side that is missing follows from the other one and the `viewBox`; a `viewBox` alone states only proportions. A size in the CSS of an SVG does not count, as in Chromium; other browsers were not tried. A file that is cut off is refused. The name under which the file is stored is made by the server: it is random, with the extension of the type that was found. The image's `name` can be changed. At first it is the one that was sent, without a path and without characters that cannot be seen or stored, and cut after 255 characters. When nothing is left, it is `image` with the extension of the type. Amended 2026-12-25 (D8.1). Amended 2026-12-25 (D8.2).

**An SVG is refused unless all of it is known to be safe.** It is read by a strict XML parser, `saxes`, and compared with a list of allowed elements and attributes. What is not on the list refuses the file, and so do a document type, a processing instruction, and an address that leads out of the file. One that is not valid XML, or not in UTF-8, is `unsafe_svg` too. There are two exceptions. The notes of drawing programs such as Inkscape are on the list by their namespace only: their elements may have any name, and an address in them may lead out of the file. This rests on browsers not knowing those namespaces; Chromium loaded and ran nothing from them when it was tried. A photo may be part of the file, as JPG, PNG, WebP or GIF; its type is taken from its label, and its bytes are not read. An SVG is not measured by how long it takes to draw: parts that repeat each other through `use` or `mask` can double the work with every level and stop a visitor's tab. Nothing is removed from a file: it is stored as it was sent, or not at all. Amended 2026-12-25 (D8.1).

**Alt text** is the image's own, for every place that uses it. `alt` is translatable and `""` when empty. Its translations are written straight to Medusa's Translation Module when the image is saved. They have no `original` and are never out of date, they do not count for how far a page is translated, and one that was edited in Medusa's screen is simply the current one. A save changes only what it names, and the last one wins. It refuses a language that the store does not have, and that of the original, because there is no draft that could keep such a text. The image and its translations are saved together or not at all: they are written under the lock on the image's row, on a second connection, in the same turn as the texts of entries ([0007](0007-languages-and-translations.md)). Amended 2026-12-25 (D8.2).

**Where an image is used** is in `storefront_studio_image_usage`: `image_id`, `entry_id`, `version_id`. A version has a row for each image of the library that it names, in a field or a translation of one, also in the items of a list (amended 2026-12-26 (D9.2)), written in the transaction that writes the version. An image that does not exist gets none, and the rows of one that is deleted go with it. What a translation was made from (`original`), and what it may overwrite in Medusa (`replaces`), names no image. An image is in use when a draft names it, or the live version of an entry that is live, which is its last published one. An image that was put into a live text through Medusa's own screen is not counted. Amended 2026-12-25 (D8.3). The rows are written with the definitions of that moment. So an image that only a block or a field without a definition names has none once the version is written again, and can be deleted for good, although the draft keeps its id ([0012](0012-custom-blocks.md)). When the definition comes back, the next save of the draft counts it again, or warns that it does not exist. Amended 2026-12-26 (D10.4).

**Deleting** is for good, and is refused while the image is in use. The transaction locks the image's row, checks the use, removes the translations and deletes the row; when that fails, the translations are put back. The file is deleted after the commit, and one that could not be deleted is logged. Amended 2026-12-25 (D8.2). A write of a version takes a shared lock on the rows of its images, in sorted order, so that no server deletes an image while another starts to use it. It takes them before the locks on the entry and its draft, which stay free while a delete takes its time, and on each server only a few writes at once wait for one image, because each has a connection that the delete may need. They hold up only a delete, not a change of the alt text. Two changes take them after the lock on the entry instead, for all images that the entry's versions name, because these are read from the table, and published versions change only under that lock. An undo of a publish or an unpublish does so before it makes the earlier version live again, so that no image of it is deleted at that moment, and it puts the version back also when one was deleted before. Deleting an entry does so after the lock on the draft too, because deleting an image removes rows of the same table, and the two could otherwise wait for each other. This order is safe: the shared locks do not exclude each other, and deleting an image never waits for the lock on an entry or a draft. An upload that is undone after content has started to use the image leaves it in the library, and the log says so. Amended 2026-12-25 (D8.3). When only earlier versions name the image, the answers say which, so that the editor can be warned.

**An image that does not exist** can be named by a draft, for example after an earlier version was restored. A save keeps it and warns with `unknown_image` at the field. A publish refuses it with the same code. In a translation in a language that the store does not have, or in that of the original, it only warns, because no editor could reach it there. Amended 2026-12-25 (D8.3). On a live page, a translation that names one gives the original's image, and an original gives `null`.

**The Store API returns an image as** `{ url, alt, width, height }`, or `null`. `alt` is in the language of the answer and falls back to the original. The images of an answer are read together after its texts, because a translation can name another image, and outside the transaction that reads the live tables. So when an image is taken off a page and deleted while an answer is made, that one answer can still be of the page as it was, without the image. A preview has them as they are live, because an image has no draft. Amended 2026-12-25 (D8.4).

**Admin routes** are under `/admin/content/images`:

| Route | Does |
| --- | --- |
| `GET /`, `POST /` | List; upload one file as `file`, in a multipart body |
| `GET /:id`, `POST /:id`, `DELETE /:id` | Read; save any of `name`, `alt` and `translations`; delete |

An image is `{ id, url, name, type, size, width, height, alt, usage_count, created_at, created_by }`. One that is read alone also has `translations`, a text for each language that the store has, `used_in`, the entries that use it as `{ id, type, title }`, and `earlier_versions`, the entries of which only earlier versions do, with their number as `count`. `usage_count` is the number of entries in `used_in`. Both lists have the title of the draft and are sorted by it. Amended 2026-12-25 (D8.3). `created_by` has the form of `saved_by` in a draft. An upload and a save answer with `{ image }` in the form of one that is read alone, and a delete with `{ id, object: "image", deleted: true }`. `translations` also has a text that is not served because the field is switched off in Medusa's settings. Amended 2026-12-25 (D8.2).

In a store with Medusa's roles and permissions, these routes ask for the permission on `file` that Medusa's own uploads do: `read` for the list and an image, `create` for an upload, `delete` for a delete, and `update` for a save, which Medusa's uploads do not have. Amended 2026-12-25 (D8.2).

The list is `{ images, count, offset, limit }`, the last uploaded first. It takes `q` for the name, `type` with one value or several, `is_used` with `true` or `false` (amended 2026-12-25 (D8.3)), `created_at`, `order` by `name` or `created_at`, `offset` and `limit`, in the form of the entries' list ([0005](0005-the-content-api.md)). Amended 2026-12-25 (D8.2).

A save that is refused has Medusa's form with one `code`: `invalid_locale`, `unknown_locale`, `original_locale` or `duplicate_locale` for a language, `invalid_text` for a text that cannot be stored, and `required` or `too_long` for a name, which has up to 255 characters. A body of the wrong shape, and an upload without exactly one `file`, get a `400` without a `code`. Amended 2026-12-25 (D8.2).

**The Media page** sends each file alone, three at a time, and the others wait. An upload goes on while its drawer is closed or another screen of the admin is open, and closing the tab asks first. One that is cancelled is stopped while it is being sent. When all of it is sent already, the server may have stored it, so its answer is waited for and the image is then deleted. This can leave an image behind. When that answer is lost, or the delete fails, also for a role that may not delete, the file stays in the list, which says so. When the last bytes arrived just before the request was stopped, nobody is told, and the image shows up in the library. One that failed stays in the list until it is sent again by hand or dismissed. An error of the server (`5xx`) counts as a lost answer once all of the file is sent, because it can come after the image was stored.

The uploads belong to the user who chose the files, not to the tab: Medusa does not load the admin again when someone signs out and another one signs in. The queue asks the server who is signed in before it sends or deletes anything, and when Media opens. After a logout, what waits is not sent; the same user finds it in the list and can send it again. For another user, everything is stopped and forgotten, and nothing of it is shown, sent or deleted. An image that was already being stored then stays. Amended 2026-12-25 (D8.5).

**The editor's picker** is the same library in a drawer over the form. It sends files through the same queue, shows only its own, and chooses the first one that is stored, unless someone has chosen or typed meanwhile. It has the alt text of the chosen image in the original language, also while the editor is in another one, because a text typed there would otherwise be taken for a translation. "Use image" saves that text first and then puts the image in the field, so a save that fails chooses nothing. In a language, an image is the original's until another one is chosen, and choosing the same one again leaves it so. Amended 2026-12-25 (D8.7).

The errors of our own are `unsupported_image`, `unsafe_svg` and `image_too_large` for a file, and `image_in_use` with `used_in` for a delete, all as `400`.

**The event** `storefront_studio.image.updated` is sent after a save that changed an alt text, also a translation. It has `{ id, entries }`, the live entries that use the image as `{ id, type, slug, locales }`, like the events of an entry ([0005](0005-the-content-api.md)). An upload and a delete send none: the first changes nothing that is live, and the second only a page that got the image through Medusa's own screen. Such a page is not in `entries` either, as it is not in `used_in`. `entries` is empty when no other live page uses the image, and the event is sent all the same. It is read after the save is stored: a page that is published later has the new text and sends an event of its own. A page that comes back because an unpublish or a publish is undone sends none, so when it was not live with the image at the moment of the read, no event names it. An alt text that is edited in Medusa's screen sends none, like every other text there. The name is exported as `ImageEvents`. Amended 2026-12-25 (D8.4).

**Two dependencies** of the plugin come with this: `multer`, which Medusa uses for its own uploads, and `saxes`.

## Consequences

- Product descriptions, site settings, menus and custom blocks get images, their use and the rules for deleting from the field's kind.
- Some harmless SVG files are refused, and have to be exported in a simpler form. The list can grow.
- Each upload is in the server's memory while it is stored, as with Medusa's own route. The Media page sends three at a time (amended 2026-12-25 (D8.5)), but the server does not limit how many arrive at once, so many admins together, or a script, can fill the memory. Amended 2026-12-25 (D8.2).
- When the plugin's table and the file storage disagree after a crash, a file is left over, never an image without its file.
- Medusa sends its events after the commit, so a change can fail when it is stored already. An upload and a save are then undone. A delete cannot be: it goes on with the file, and the error is logged. Amended 2026-12-25 (D8.2).
- A stored `url` stays as it is when a store changes its file storage; moving the files is the store's work.
- Two people who edit the same alt text at once are not told of each other.

## Alternatives

- `id`, name and type in the Store API: declined by the owner; they can be added later.
- Refusing only known dangers in an SVG, or no SVG at all: declined by the owner; the first is easier to get around, the second departs from the spec.
- Removing what is unsafe from an SVG: not taken at scope, because a cleaned file can still be read differently by a browser, and the editor would not know that it changed.
- `image-size` for the measures: declined by the owner; the bytes are read for the type anyway.
- An XML parser of our own: declined by the owner, because the check is about security.
- Publishing a page with a deleted image: declined by the owner; the gap would be seen by visitors first.
- Alt texts in translations of our own, with marks for out of date: declined by the owner; Medusa's screen would not show them.
- An event with only the image's id: declined by the owner; each storefront would have to find the pages.
- Several files in one request: declined by the owner; each file has its own progress, cancelling and error.

## Rules

- **Uploads.** Take the type and the measures of a file from its bytes, never from its name or the type that was sent. Refuse an SVG with anything that is not on the list of allowed parts, and never repair one. Make the stored file's name on the server.
- **Image use.** Every write of a version writes its rows in the usage table in the same transaction, under a shared lock on its images, taken first and in sorted order. Delete an image only under its row's lock, never while a draft or a live version names it in a field that is defined, and the file after the commit. (with: 0003, 0012)
- **Missing images.** Keep an image that does not exist in a draft with the warning `unknown_image`, refuse it on a publish, and never let it break an answer of the Store API.
- **Alt text.** Write an image's translations only in a save or a delete of the image, through the Translation Module's service and under the image's row lock, and put them back when it fails. Send `storefront_studio.image.updated` with the live entries that use it when an alt text has changed. (with: 0005, 0007)
