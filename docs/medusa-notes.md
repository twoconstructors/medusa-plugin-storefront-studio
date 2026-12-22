# Notes on Medusa's behaviour

Found on 22 December 2026 by testing a throwaway version of the plugin on Medusa 2.25.1. The rules that shape the product are in [the product spec](product-spec.md#validation); this page holds the details a builder needs. Check a line again after a Medusa upgrade.

## Data and translations

- **Ids:** give each model its own id prefix. With a shared one, caching tags the wrong entity.
- **Writes:** use the generated service methods with `@EmitEvents()`. Raw SQL does not invalidate the cache.
- **Translation references** are `toSnakeCase(model.name)`, and `model.name` is PascalCase. Put the `StorefrontStudio` prefix in model names too.
- **Index names:** the table prefix is long, so check that generated names stay under PostgreSQL's 63 bytes.
- **Translatable fields** are saved to `translation_settings.fields` once, on first start. A field added later needs a script in the plugin's `src/migration-scripts`, which `db:migrate` runs.
- **`listTranslations`** hides fields that are switched off in Medusa's settings. Ignore those when looking for edits made outside the plugin.
- **Latvian and Estonian** are not among Medusa's 52 locales, and the admin cannot add them. `translationService.createLocales({ code, name })` works. Enabling a code with no locale record crashes Settings → Translations.
- **Removed languages:** Medusa keeps serving their translations. Check `store.supported_locales`.

## Workflows and errors

- **Locks:** the default lock covers one process only. Use `pg_advisory_xact_lock` for slugs.
- **Conflicts:** Medusa replaces the message of `MedusaError.Types.CONFLICT` with a general one, so send our own 409 response.

## Admin

- **Widget zones** must be a plain string literal. With `as any`, the build drops the widget.
- **`product.details`** renders at the bottom of the product page.
- **Tailwind:** the store's admin build can skip classes that only the plugin uses. Use inline styles or our own stylesheet for layout.
- **`RouteFocusModal.Title`** ignores `className`; use `asChild`.
- **Routes:** use `[[section]]` and `[section]/[id]`. The splat folder `[[*]]` is not a legal name on Windows.
- **Left menu:** Medusa has no official way to replace it, so we don't. The plugin's menu sits inside the page (see [Navigation in the admin](product-spec.md#navigation-in-the-admin)).
- **Sidebar sub-items** need an explicit `rank`.
- **List toolbar:** the bar on Medusa's Products and Orders lists comes from `_DataTable`, which is internal and deprecated, so a plugin cannot import it. The public `DataTable` puts filter, sort and search together on the right. We build a small bar of our own from `@medusajs/ui` parts.

## Files

- **`listFiles`** in the File Module throws unless it is filtered by id. The media library therefore needs its own table.
- **Upload progress:** Medusa's client does not report any, so the upload component sends its own request to `/admin/uploads`.

## Tools

- **`plugin:build`** fails when the plugin has no TypeScript file outside `src/admin`.
- **`plugin:db:generate`** needs `DB_USERNAME` and `DB_PASSWORD`.
- **Production mode over plain HTTP:** send `x-forwarded-proto: https`, or the admin login fails.
