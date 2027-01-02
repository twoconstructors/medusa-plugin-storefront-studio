---
paths:
  - "packages/plugin/src/api/**"
  - "packages/plugin/src/modules/**"
  - "packages/plugin/src/workflows/**"
  - "apps/storefront/lib/**"
  - "apps/store/integration-tests/http/**"
---

# Rules: The admin and the Store API

The numbers at the end of a rule are its records in `docs/adr`. Open one when the line is not enough.

- **Response shape.** Return the own fields of a type, a block or a list's item under `fields`, never beside the plugin's keys. Add keys to a published shape; do not rename or remove them. (0005)
- **Routes.** Store routes are under `/store/content`, admin routes under `/admin/content`, one set for every content type, with GET, POST and DELETE only. What describes a product, a collection or a category has a store route and an admin route of its own, by Medusa's id, and that for products is a list; what is found by its placement, such as the homepage, settings and menus, has a store route of its own. Every change runs a workflow. (0005, 0013, 0014, 0021)
- **Permissions.** Put `mayDoContent(…)`, or Medusa's own permission for images and form messages, first in the middlewares of every admin route, before the body or the query is checked, and add the route to the list in `content-permissions.unit.spec.ts`. What puts content live, offline or in a place is `update`. (0026)
- **Redirects.** Leave the `404` of an entry's route as it is, and tell where the entry of an old address is only in the route for redirects. What is live at an address always comes before who had it, and a typed redirect between the two. (0019, 0025, 0005)
- **API tests.** Take what several files need from `http/helpers.ts`: the sign-in, the requests, channels, languages, and entries past the API. Add to it rather than copy. (D38)
- **Own errors.** Send `revision_conflict` as 409, `invalid_content` as 400 with every error's `path`, `code` and `message`, `entry_in_use` as 400 with the `placements`, `image_in_use` as 400 with `used_in`, and `invalid_form` as 400 with its errors in the form of those of `invalid_content`, and `too_many_messages` as 429, from the route itself. A `slug_in_use` also has `used_by`: the `title` of a live entry that has the address, and the `sales_channel_ids` that both are in, `null` for all. (0005, 0011, 0016)
- **Preview token.** Sign it with a key derived from `jwtSecret` for previews only, for one entry and its draft or one version, for 15 minutes. Take it from the header, answer every unusable one with the same `401`, and never log it. (0009, 0002)
- **Preview answers.** Return a version in the shape of a live entry, only to a key that has one of its channels, and always with `no-store`. (0009, 0005, 0006)
- **Products in lists.** Read products and their channels through Medusa's modules or its query, never by SQL on its tables, and ask for the permission to read products where an admin route lists them or returns Medusa's texts of one, and for the one to read sales channels where it returns their channels. (0013)
- **Forms.** Take a message only for a form that the visitor can see now, and answer the trap as if the message was stored, before `additional_data` or a store's own check is looked at. Count a form's messages of the last hour in the transaction that stores the next one, under the lock on the form. (0016, 0005)
- **Asking npm.** Ask npm for a newer version only in `GET /admin/content/version`, which only Site settings calls, at most once a day also without an answer, and send nothing but the package's name. Let no test reach npm. (0014, 0023)
- **Default SEO texts.** Leave it to the storefront to use the settings' texts for a page, and never return them as the page's own. (0014)
