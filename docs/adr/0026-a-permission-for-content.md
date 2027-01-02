# 0026. A permission for content

- Status: accepted
- Date: 2027-01-02
- Supersedes: none

## Context

In a store with Medusa's roles, every admin user could edit and publish content, change the menus and redirects and delete them, whatever their role was. Only images, form messages and the lists of products, collections and categories asked for Medusa's permissions. Medusa documents how a plugin adds a permission of its own, and has all it takes from 2.23.0 on.

## Decision

**A permission of the plugin's own,** `storefront_content`, with `read`, `create`, `update` and `delete`, made and checked as Medusa documents it. It is required from 0.4.0 on, the owner's decision of 2027-01-02. In a store without roles, nothing asks for it.

**The policies come from a data migration script,** `storefront-studio-content-policies`, which `db:migrate` runs once. It is switched off where roles are not installed, and then does not count as done, so a store that gets roles later has the policies after its next `db:migrate`. It adds only those that are missing.

**Every admin route under `/admin/content` asks for a permission,** with `authorize` as its first middleware. Those for entries, placements, redirects, links, definitions, languages, storefronts and the version ask for `storefront_content`. Publishing, scheduling, ending, restoring and placing are `update`, duplicating is `create`, a token for the preview is `read`, and an import of redirects needs `create` and `update`, because it does both. Images and form messages keep Medusa's permissions for files and customers ([0011](0011-media-library.md), [0016](0016-form-messages.md)).

**The routes with Medusa's records ask for both:** that of products, collections and categories for Medusa's permission to read them, and for `storefront_content:read`, because their answers have the texts of drafts.

**The admin shows what the role may do, and the server decides.** It asks Medusa's own hooks. A screen of content that a role may not open is Medusa's "Access denied", and our menu leaves it out, with the section on Medusa's pages. A button that it may not use is disabled and says which permission is missing. Without `update`, an editor is there to be read, with its preview and history. The menu item "Storefront" is there for everyone, because Medusa would want all permissions that it names, and a role that only reads form messages needs it. Amended 2027-01-02 (D43). The screens of images, form messages and products do the same with `file`, `customer` and `product`: without `read`, each is "Access denied" too, and what changes images or deletes messages is disabled with the reason. The editor of a product's description asks only for `storefront_content`, because it works without the product's name.

## Consequences

- After the update, a role cannot open content until someone gives it the permission. Before the migration has run, Medusa's super admin cannot open it in the admin either, because the admin knows only permissions that are stored. After it, the super admin has all four.
- A role that may see images sees the titles of the content that uses them, also of drafts, and a role that may create or change content gets it in the answer, also without `read`.
- A role for images alone cannot translate alt texts, and one for messages does not see the name of a message's language, because the languages are part of the content.
- A secret API key has the roles of the user who made it, so a script that writes content can need the permission too.
- Medusa starts its roles only with a licence key, so the tests use stand-ins: for the module in the unit tests, and for Medusa's two answers about roles in the browser tests. The changelog and the README say so, with the command that runs the script by hand. Amended 2027-01-02 (D36).

## Alternatives

- **Policies made at each start of the server:** declined, because Medusa documents the script.
- **A permission for each type of content, or one to publish:** declined until a store needs it. Both can be added later without taking this one away.
- **An option that switches the check on:** declined by the owner. A store would stay open without knowing it.
