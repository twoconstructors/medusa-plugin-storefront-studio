---
paths:
  - "packages/plugin/src/admin/**"
  - "apps/store/integration-tests/browser/**"
---

# Rules: Medusa's admin

The numbers at the end of a rule are its records in `docs/adr`. Open one when the line is not enough.

- **Admin addresses.** Give each section its own address under `/app/storefront`, and keep a list's search, filters, sorting and page in the query, also while an entry's editor, an image or a message is open over it. A list in a dialog or a drawer over the editor's form is not in the address. An editor leads back to the screen it was opened from, or to its list when the product is gone or there was nothing to load. A collection and a category have no list of ours: theirs leads to Medusa's page of the record, or to Medusa's list. (0008, 0005)
- **Admin packages.** Import from `@medusajs/ui`, `@medusajs/icons`, `@medusajs/dashboard/components` and the shared packages that are declared as peers, never from inside the dashboard. A package that the dashboard does not share is a dependency of the plugin and the owner's decision. Give all of Tiptap's packages the same exact version, and dnd-kit's the exact versions that Medusa's dashboard has. Use a Tailwind class only if Medusa's dashboard uses it too, and inline styles or our own stylesheet for the rest. (0008)
- **Drawn screens.** Build the editor, the media library, the lists of pages, product descriptions and menus, the page of a menu, the site settings, the form messages, and the section on Medusa's page of a product as they are drawn in the "Storefront Studio screens" artifact, except where a record, the spec or a later deliverable says otherwise. Use a component of our own only where Medusa's cannot look so. (0008)
- **Admin data.** Call routes through Medusa's JS SDK, or `postWithDetails` where a screen needs more of an error than its message and code, and `postFile` for a file. Add what a screen needs to the content API, not to a route of its own. (0008, 0005)
- **Lost answers.** When the answer to a change is lost, read what is stored before sending it again, and never repeat a publish, or a create that could make a second one, without asking. (0008)
- **Admin texts.** Write every text of a screen as a key under `storefrontStudio`. Only a definition's labels and description come from the definition, as the default of their key. (0008, 0004)
- **Admin actions.** Show an action that cannot be used as disabled, with the reason; leave out one that is not built, and one that has nothing to choose from or does not know that yet. In a language, leave out what only the original has, and say in the editor's form that it is there. The editor's Settings tab is the same in every language, except the texts for search engines and the sharing image. A product's description, a menu and the site settings have no Settings tab, so their languages are switched in the summary. (0008)
- **Undo.** Make every change of the editor's draft through `DraftStore`, with the place where it happened, so that it can be undone. Ask before taking out what cannot come back, and say so; replacing a value that does not fit needs no question. Either starts the list again. (0008, 0012)
- **Summary.** Publish from the editor only by way of its summary, which compares the saved draft with the newest version. What is switched there changes the draft only with "Publish". It never stops a publish because something could not be loaded. (0008)
- **History.** Restore a version only through `DraftStore`, after the draft is saved, and ask only when the draft has changes that are not published. A restored draft counts as such until it is published. Change nothing until it is known which draft is stored, and never restore again by itself. (0008)
- **Names from Medusa.** Ask for them by id, at most 100 in one request, and only to show them. Only the sales channels and the categories of posts are loaded as a whole list, with `useSalesChannels` and `usePostCategories`. A name that is gone, not loaded or not allowed never changes the choice, and the field says which it is. (0008)
- **Browser tests.** Prove a screen with Playwright on a production build, as part of the gate. Write each browser test file so that it passes when it runs alone. (0008)
- **Accessibility.** Add each new screen, dialog and drawer to `accessibility.spec.ts`, and fix what it finds in our own parts rather than leave it out. (0008)
- **Any type of entry.** Write the list, the editor and the dialogs for entries of any type, ask the definition what there is, and give a text that says "page" its variant with the context `entry`. (0020, 0008)
