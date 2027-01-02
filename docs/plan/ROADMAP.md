# Roadmap

What comes next, in which order, and what can be built at the same time. What is done is in [SHIPPED.md](SHIPPED.md), and what each thing should do is in the [product spec](../product-spec.md).

## Fifth release, 0.5.0

Everything that the review after 0.4.0 found, except R1 to R10, which are fixed in 0.4.0 ([D36](D36.md)). The owner asked for all of it in one release on 2027-01-02, as its main goal. So each finding ends in a change of the code, or of the document that it is about, and nothing else is built. The codes M1 to T12 are the review's. What each says is in its document, [Storefront Studio: review after 0.4.0](https://claude.ai/artifact/Biyx5FXSDRHDLYejJ1f6o8), which only the owner can open, so the plan of a lane repeats what it needs.

| | Delivers | Findings | Waits for | Drawn | Migration |
| --- | --- | --- | --- | --- | --- |
| D37 | Documents that are right and easy to find | P6, P7, G5, G12, T10, T11 | nothing | no | no |
| D38 | Faster tests, and tests of what nothing proves now | T1, T3, T4, T5, T6, T7, T8, T9, T12, G3 | nothing | no | no |
| D39 | The data layer: speed, keys and locks | M1 to M11 | nothing | no | yes |
| D40 | The React package and the example storefront | F1, F2, F3, F4, F5, F6, and the fetch helpers of G11 | nothing | no | no |
| D43 | The admin's requests and state | A1, A3, A4, A7, A10, A11, A12, A13, A14, T2 | nothing | no | no |
| D41 | Workflows, jobs, images and routes | W1 to W13, A2, A8, A9 | D39, D43 | no | yes |
| D42 | Definitions and options | P1, P2, P3, P4, P5, M12 | D37, D39, and D41 for M12 | no | no |
| D51 | The page editor, the site settings and a menu's page on Medusa's form library | U6, U26, A5, A6 | D43 | no | no |
| D44 | Lists and drawers | U1, U2, U3, U5, U8, U13, U15, U16, U17, U21, U22, U25, U28 | D43 | U3, U5, U16, U21 | no |
| D45 | The editor, the preview and the frame of the screens | U4, U7, U9, U10, U11, U12, U14, U18, U19, U20, U23, U24, U27, U29, U30 | D51 | U18, U20 | no |
| D46 | Content moves from one store to another | G4 | D41, D44 | yes | no |
| D47 | Lists of collections and categories, work on several, and old versions | G2, G6, G7 | D41, D44 | yes | no |
| D48 | The blog and rich text | G1, G8, G9 | D41, D42, D45 | yes | yes |
| D49 | Forms, images and redirects | G10 | D41, D42, D44 | yes | yes |
| D50 | A link that shows a draft without a login | G11 | D41, D45 | yes | yes |

**The drawings:** 50 screens on the page "Fifth release" of [Storefront Studio screens](https://claude.ai/artifact/HPEPjJ4Tjkma6XvvsmRors#page-p6), which the owner confirmed on 2027-01-02. Where the text below and a drawing differ, the drawing holds.

**The order:**

1. **Side by side,** at once: D37, D38, D39, D40 and D43. They merge into `development` only once 0.4.0 is in `main`, because its checks run on `development`.
2. **Then** D42, as soon as D37 and D39 are merged, D44 and D51, side by side, as soon as D43 is, D45 after D51, and D41 after D39 and D43.
3. **Then the new features,** D46 to D50, side by side, each as soon as the lanes that it waits for are merged.
4. **Last** a review of everything together, and the run of T4: a store with content from 0.4.0 is updated to the new version.

**What keeps the lanes apart:**

- Only D39 moves code in `modules/storefront-studio`, and only D43 in `admin/lib`. Others wait for them. Later lanes add to those files and move nothing.
- D38 merges its shared helpers for the tests first, as a pull request of its own, because every lane adds tests.
- D37 splits the README first. Until that is merged, a lane writes what it has for the README in its plan.
- D51 has the editor, the settings and the menu's page for itself until it is merged. Then D44 has the lists and the drawers, D45 the editor, the preview, the layout and, as its last step after D44 is merged, the changes across all screens (U7, U27, U29).
- What a store may build on is the list "Public API" in the plugin's README ([0017](../adr/0017-releases.md)). A lane that adds, renames or changes something in it changes the list too, and names a break in the changelog. D37 keeps the list in the README when it splits it.
- Two lanes with a migration merge one after the other. The second one merges `development`, deletes its own migration and generates it again.
- A lane first looks whether a finding still holds and proves it with a test that fails. One that does not hold goes back to the owner with the reason. So does a fix that would take something away from stores or editors, or that a supported version of Medusa cannot do, with what would be lost. No lane closes a finding with a note.

Each lane writes its plan as `docs/plan/D<n>.md`, which names what became of each of its findings, merges `development` into itself before its gate and goes into `development`. `main` stays as it is until the owner asks for the release.

### What the owner decides

On 2027-01-02 the owner decided 3 to 6. Decisions 1 and 2 are recommendations that the owner has seen and not changed: the lanes plan with them unless the owner says otherwise.

1. **Names of blocks and types (P1, D42).** The review proposes that a store's own block wins over one of the plugin's with the same name. For the names that exist now this would do harm: pages that have the plugin's block would be read with the fields of the store's. Recommended: the names of 0.4.0 stay reserved, and one that the plugin adds from 0.5.0 on gives way to a store's own, with a line in the log.
2. **GitHub Actions by themselves (T1, D38).** Record [0018](../adr/0018-a-lighter-process.md) has them only by hand, to save minutes, which cost nothing since the repository is public. Recommended: once a week, the gate on the newest Medusa, and `pnpm check` on each push to `main`. Pull requests stay without.
3. **A link to a draft without a login (G11, D50).** It weakens security on purpose. Decided: one link for one draft, only to read, which ends after 7 days and can be ended before or extended.
4. **Fields of the contact form (G10, D49).** Decided: a developer defines a store's own fields in code, as for blocks, and editors do not build forms.
5. **Authors of posts (G8, D48).** Decided: an author is an entry of a type of its own, with a name, a picture and a text, as a category is. What a post has as its author now stays until an editor chooses one, and the Store API keeps its text `author`.
6. **Forms (U6). Decided by the owner on 2027-01-02:** Medusa's form library everywhere, also in the page editor, the site settings and a menu's page, and not only in forms with a "Save" button, as was recommended. `react-hook-form`, `zod` and what joins them are new dependencies, in the versions of Medusa's dashboard.

Two things only the owner can do, on GitHub: switch on private vulnerability reporting, which `SECURITY.md` will name (G12), and delete the 15 old tags of Slipway (T11).

### What changes of what the owner had confirmed before

The new drawings have all of it.

- **Create menu and Create redirect (U3)** are drawn and confirmed as drawers. Medusa creates in a `FocusModal`. Drawn again Medusa's way, by record [0023](../adr/0023-medusas-patterns-first.md). "Add item" in a menu too. The settings of a sales channel are created from a choice, and their drawing says which fits.
- **The lists (U5)** are drawn with a status in a badge. Medusa's have a dot and a text, and lower rows. Drawn again Medusa's way, for all lists at once.
- **Deleting many (U16).** Whoever deletes more than one page of rows types their number. Now one click does it (D31).
- **Publish without changes (U18),** on a menu and in the site settings, looks the same as with changes, as drawn.
- **The width "Desktop" (U20)** is all the room beside the form, by the spec. It becomes a real desktop width that is scaled down, and the editor has tabs in a window below about 1000 pixels.
- **The import of redirects (U21)** lists the lines that change something that is there. Drawn is only their number.

D44 and D45 build these in their last steps, and change the spec and record [0008](../adr/0008-admin-screens.md) with them.

### What breaks for a store

All of it is in this one version, and in the changelog under "Breaking".

- **A field that was not made with `field`** is refused when the server starts (P3). Now an object of the same form passes.
- **Images** above about 268 million pixels, SVG files with very many elements, and base64 that is not written as usual are refused (W8, W13). What is stored stays.
- **Stores with Medusa's roles:** the screens of images, messages and products ask for Medusa's permissions for these, and who may not read users sees no email address of one (A1, W10).
- **The module's service,** for code that calls it directly: other names and answers, except for `findFormMessage`, and no generated method that writes (M9).
- **Medusa's audit log** names what is done with content in another way than before (W1).
- **A link into the plugin's README** leads to a shorter page with a link to the reference (P7).

Old names of constants and helpers stay and are marked as deprecated (P4, W7). Old versions are deleted only when a store sets the option (G6).

### Findings that are not fixed as they are written

- **"No filter for unused images" (a part of G10) is wrong.** The media library and the editor's choice of an image both have the filter "Use" with "Not used", which also counts drafts, scheduled versions and the live content. API and browser tests prove it. Nothing is built.
- **P1** would do harm as it is written, see above.

Five findings end in code although the review proposes only a written reason, as the owner wants:

- **U1, Medusa's `DataTable`.** The lists take the public one of `@medusajs/ui`, which is the same in 2.23.0 for what we need: its table, selection, search, sorting and pages. What the review says would be lost stays, because these parts can be our own inside it: "Add filter" on the left as the owner decided, the row for a phone as another set of columns, a menu whose disabled actions say why, and "Select all" that the list finds. D44 builds one list first, and goes to the owner if one of these does not work.
- **U6, `react-hook-form` with `zod`.** In all forms: D44 does those with a button, D51 the three that save by themselves.
- **U7, `Text`.** In place of the raw elements for text, with a lint rule that keeps it so.
- **M9, the service.** Its methods get Medusa's names and answers, such as `listAndCount…` with `[rows, count]` and `create…`. The generated methods that write are refused, because they skip every lock. `findFormMessage` is in the README's list "Public API", so it keeps its name and its answer. No route and no workflow of a store changes.
- **M12, the registry.** The service owns the definitions, and server code gets them from the service. The screens keep the plugin's own, which need no server.

### D37. Documents

1. **The README in two (P7).** What the plugin is, the set-up, the options, the public API and a list of the guides stay. The reference goes to `docs/reference/`. Its links name the tag of the release, so that npm's page of a version leads to the documents of that version. P6 goes with it: `RedirectEvents`, `STOREFRONT_STUDIO_MODULE`, and what the wrapper `storefrontStudioDeleteProductDescriptionWorkflow` is for.
2. **Guides and rules:** taking the plugin out or going back a version, with what stays and what is lost (G5), and `SECURITY.md` (G12).
3. **Corrections:** the six places of the spec (T10) and the leftovers of the template (T11), among them the README of `apps/store/src/modules` that the plugin's README links to.

### D38. Tests and tools

1. **Shared helpers, merged first:** one `helpers.ts` for the API tests and the languages set back in the browser tests' fixture (T7), one login for each worker with one test of the form (T3), the list of tables from the models (T12), the script without a use (T8).
2. **What the gate says:** a test that passes only the second time is named and fails the gate unless it is on a short list, and one constant for the pause before a draft is saved (T6). `strict` for the tests, and `noUncheckedIndexedAccess` in all packages (T9).
3. **What nothing proves now:** the packed plugin in an empty folder (T5), a file storage that speaks S3 (G3), and the update from a released version (T4), which the release runs from then on.
4. **The newest Medusa** each week, and the amended record 0018 (T1), after decision 2.

### D39. The data layer

Measured first, on a store with a few thousand entries and versions, because the review only read the queries, and again after each change.

1. **Moves:** the types and the pure logic in a folder of their own, and one name for one thing (M11). A commit that only moves.
2. **Speed:** only the tables that a type can have (M1), the indexes of the versions and the placements (M2), a column for the date and an index for the categories (M3), and the redirects that a change can reach in place of all (M10).
3. **Keys:** the two foreign keys by hand become relations of the models, as Medusa does it (M4). The new migration must not drop and add a key that is there.
4. **Locks and reads:** a locking read that throws outside a transaction (M5), one turn at a time inside the service (M6), one way to read live rows (M7) and lists in one snapshot (M8).

5. **Medusa's names** for the methods of the service, and no generated method that writes (M9). Last, because it reaches every route and workflow.

M6 touches `workflows/steps/medusa-texts.ts`, which D41 moves afterwards.

### D40. The React package and the example storefront

1. **Languages:** one folder for a route in place of two, with `proxy.ts` (F2), `lang` on `<html>`, `hreflang` and a canonical address, a choice of the language (F1), and the languages in the cache with an answer when they cannot be loaded (F4).
2. **Requests and errors:** small helpers in the package that load content, without another dependency (G11), the example with them and with Medusa's SDK (F3), an error page and the security header for all pages (F5).
3. **The package:** the three types in the comparison, `RichText` without a crash, and `connectToEditor` exported (F6).

### D41. Workflows, jobs, images and routes

1. **Moves:** what is not a step leaves `workflows/steps` (W5). A commit that only moves.
2. **Medusa's ways:** the audit log's names (W1), `query.graph` for Medusa's records (W2), `methods` in the middlewares (W12), both of which 2.23.0 has, `additional_data` for the hooks of publish and schedule (W6), names with the plugin's prefix (W7), and workflows for what the schedule refuses and for the email about a message (W4).
3. **What can go wrong:** a job each night for what a lost event left over (W3), the first failure of a schedule in the database (W9), the limits of images (W8), no email address of a user without the permission to read users (W10), and one way for the same job (W13).
4. **Types of the answers** in one file, for the routes and the admin (W11, A2), and the two lists that take a role or ids (A8, A9).

### D42. Definitions and options

1. **Names** of later blocks (P1), after decision 1, and the ones that do not line up (P4).
2. **Options** with a type, and a line in the log for a key that nobody knows (P2). Medusa adds keys of its own to the options of a plugin, which must not be named there.
3. **Fields** that only the helpers can make, with an opaque type (P3), then the types of a block's fields from its definition. The plugin's own definitions go through the checks of a store's (P5).
4. **The service owns the definitions (M12),** after D41 is merged, because it reaches about 35 files of the server. It supersedes that part of record [0012](../adr/0012-custom-blocks.md).

### D43. The admin's requests and state

1. **The checks first:** the rules of React's hooks and of promises, with what they find (T2), the keys of texts (A12), and tests of the transport and the hooks (A13).
2. **Moves:** `lib` in folders, and each helper once (A14).
3. **Requests:** keys for each resource (A3), one policy for time and retries (A4), Medusa's SDK where it has the method (A7), Medusa's translations loaded again after a publish (A10), and the zone without its suffix, which 2.23.0 has (A11).
4. **Permissions** of the screens for images, messages and products (A1).
5. **The form library (U6)** as a dependency, with one small form on it, proven on 2.23.0 and the newest Medusa: a store must not get a second copy beside the dashboard's. D44 and D51 build on that.

### D51. The editor on Medusa's form library

The values of the page editor, the site settings and a menu's page live in `react-hook-form`, with the blocks and the items as its lists, and `zod` checks them. `DraftStore` holds no second copy any more. What it does beside that is rebuilt around the form, and an editor loses none of it: saving by itself, one undo and redo for Content, Settings and every language, the protection against two editors, restoring a version, and clearing up an answer that was lost.

1. **The site settings first,** which have no blocks and no preview. Lost answers, conflicts and undo have to work there before the others follow.
2. **What saves** is one explicit phase with its own file, apart from the values, and the reconciliation with the server's answer is pure functions (A5).
3. **A menu's page, then the page editor,** in parts: the two tabs, one context in place of handed-down properties, and one place that knows where the focus goes after an undo (U26).
4. **A block draws itself again** only when it changes, measured with 40 blocks and five languages before and after (A6).

Proof: the browser tests of saving, undo, conflicts, restoring and lost answers pass without a change, and the cases of the unit tests of `DraftStore` are kept, also where the functions have other names. When one of these cannot be kept, the lane stops and asks the owner. Record [0008](../adr/0008-admin-screens.md) and `.claude/rules/admin.md` change with it.

### D44. Lists and drawers

1. **Medusa's `DataTable` (U1),** first in one list, then in the others.
2. **Shared parts:** one header and one body for the five lists (U25), names of classes (U28), widths of the columns (U17), contrast (U13) and one wording (U22).
3. **Medusa's other components (U2),** each proven on 2.23.0, and its forms in the drawers and dialogs with a button (U6).
4. **Behaviour:** a question before typed values are lost (U8), and no letter of the bar together with Ctrl or Cmd (U15). D31 had left that as Medusa has it.
5. **As drawn:** U3, U5, U16 and U21.

### D45. The editor, the preview and the frame of the screens

1. **Access and safety:** the link to the live page inside the editor (U9), a boundary for errors (U10), the focus after a change of the section (U11), `lang` and `dir` (U12), and the warning about one address for both (U30).
2. **Behaviour:** one source for dates, as Medusa shows them (U4), a menu that stays (U14), the address in the preview (U19), a block that opens in sight (U23), and the warning of React (U24).
3. **As drawn:** U18 and U20.
4. **Across all screens,** after D44 is merged: `Text` for texts (U7), what reaches into Medusa's components (U27), logical directions and Medusa's 768 pixels (U29).

### D46 to D50. New features

As drawn. Beside the drawings:

- **D46, content from one store to another (G4).** Medusa's way for products: a file, a summary, a confirmation, and a notification. Images, links, products and sales channels have other ids in the other store, so the file has addresses, handles and names. What is imported is a draft and never goes live by itself.
- **D47.** One list "Collections and categories" like that of the products (G2). The bar of D31 on pages, posts and images (G7): publish, unpublish and delete, with the number typed for many, and a homepage or an image in use is left out with the reason. An option for how many versions stay, off unless a store sets it (G6). The live version and a scheduled one always stay.
- **D48.** Which formats a rich text takes, for each field (G1). Images and quotes in rich text, a block for an image and one for a video (G8): a video is an address at YouTube or Vimeo and loads only when a visitor starts it. Search, author and order for the list of posts in the Store API, and authors after decision 5. The four fields for search engines on products, collections and categories (G9).
- **D49 (G10).** Forms: own fields after decision 4, an export, a mark for what is read, and an email to the visitor when a store sets its template. Images: another file for an image that keeps its uses. Redirects: an export in the form of the import, and old addresses such as `/shop/*`.
- **D50 (G11).** The link to a draft, after decision 3.

## Later

- "Used on these pages" on a product, from the table of D28
- A page tree with parents, in place of typed addresses with slashes
- Content in Medusa's store search
- Blocks nested inside other blocks
- The admin in other languages, when a store's editors need one (U2 of the audit)
- A captcha for forms that the plugin brings itself, if the limit and the hook are not enough
- Anonymous usage telemetry that a store can switch off, and that respects Medusa's own `MEDUSA_DISABLE_TELEMETRY`
- A link "Using this in a store? Tell us" in the README

## Left out

Of what the audit before 0.3.0 suggested, and why:

- **Building the names of the tables from `TABLE_PREFIX`.** Released migrations fix these names, so the prefix cannot change.
- **One email for many form messages.** The limit of D29 caps them, and collecting them would delay each email.
- **A preview without the token in the frame's address (S4).** The guide for developers says what the token means for the host's logs. A page that fetches the draft in the browser does not fit a storefront that renders on its server, as the example does, and would not cover the preview in a tab of its own, where no editor can send a token ([0009](../adr/0009-live-preview.md)).
- **Splitting the long components of the admin (C1).** That happens when a deliverable next changes them, as the audit says.
