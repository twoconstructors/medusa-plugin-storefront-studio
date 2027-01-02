# Notes on Medusa's behaviour

Found on 22 December 2026 by testing a throwaway version of the plugin on Medusa 2.25.1. The rules that shape the product are in [the product spec](product-spec.md#validation); this page holds the details a builder needs. Check a line again after a Medusa upgrade.

## Data and translations

- **Ids:** give each model its own id prefix. With a shared one, caching tags the wrong entity. It takes what is before the first `_` of an id for the prefix, so a prefix has no underscore.
- **Writes:** use the module's services with `@EmitEvents()`. Raw SQL does not invalidate the cache.
- **Names of generated methods:** Medusa's types and its code form some plurals differently. The Hero's methods end in `Heroes`, but the types only know `Heros`, which compiles and then fails.
- **JSON columns:** a generated `update…` method merges a JSON object into the stored one, so a key that is left out stays. To replace a draft's `content` whole, call `upsert({ id, content, … }, sharedContext)` on the module's internal service, `storefrontStudioEntryVersionService`, inside a method of our own service. `content-tables.spec.ts` tests both.
- **Any generated method inside an open transaction,** also a `list…`, emits the model events collected so far when it returns: before the commit, and also when the transaction is rolled back after it. A cache could then keep the old row. Inside a transaction, write with the module's internal services, such as `storefrontStudioEntryService`, and read with generated methods only before the first write. The `@EmitEvents()` on the public method around it emits the events after the commit. An error of the event bus there reaches the caller, although the change is stored.
- **A generated `create…` inside an open transaction** returns the row before it is written, so a nullable column that was not given is missing, not `null`.
- **Reading several tables as of one moment:** give a method with `@InjectTransactionManager()` a context with `isolationLevel: "repeatable read"`. Without it, each query sees what was committed when it started. Inside a transaction that is already open, the level has no effect.
- **Translation references** are `toSnakeCase(model.name)`, and `model.name` is PascalCase. Put the `StorefrontStudio` prefix in the names of the plugin's own models too. A store's blocks have names of their own ([0012](adr/0012-custom-blocks.md)).
- **All modules share** one list of translatable fields by model name, and one of id prefixes. Two models with one name or one prefix are mixed up without an error. `MedusaModule.getAllJoinerConfigs()` has the names and prefixes of the other modules, but Medusa fills it after it has created the services, so read it in `onApplicationStart`.
- **Index names:** the table prefix is long, so check that generated names stay under PostgreSQL's 63 bytes. A unique index over `entry_id` and `sales_channel_id` on the entry channel table gets a 68-character name: give it a `name` of its own.
- **A new `where` of an index** that keeps its columns is not noticed by `plugin:db:generate`: the snapshot changes, the migration does not. Add the drop and the create to the migration by hand.
- **`deleted_at`** gets an index of its own on every table. Ours are deleted for good, so `defineModel` in `columns.ts` leaves it out with `.skipDeletedAtIndex()`, which is there from 2.24.2.
- **Translatable fields** are saved to `translation_settings.fields` once, on first start. A field added later needs a script in the plugin's `src/migration-scripts`, which `db:migrate` runs. A whole new model needs none. For a model of a store, the script goes in the store's own `src/migration-scripts`. A model that is gone, or no longer translatable, at a start gets `is_active: false` there, and stays switched off when it comes back, until someone switches it on in Medusa's translation settings.
- **A migration script** is remembered in `script_migrations` by its file name alone, so one name in the store and all of its plugins together runs once: start it with `storefront-studio-`. It runs after the migrations, and `medusaIntegrationTestRunner` does not run any, so a test calls it itself.
- **`listTranslations`** hides fields that are switched off in Medusa's settings. Ignore those when looking for edits made outside the plugin.
- **Latvian and Estonian** are not among Medusa's 52 locales, and the admin cannot add them. `translationService.createLocales({ code, name })` works. Enabling a code with no locale record crashes Settings → Translations.
- **`updateTranslations` merges** into the stored translation, so a text that is left out stays live. Send an empty string to remove one (the API refuses `null`); Medusa then serves the original. Undoing a failed publish must do the same.
- **`updateTranslations` counts the translated fields** only in the texts that it is given, for Medusa's statistics. Send the whole translation, also when one text changes.
- **`updateTranslations` with only ids** writes nothing and returns the whole rows, also the texts of fields that are switched off, which `listTranslations` hides. `content-publish-translations.spec.ts` tests it.
- **Another module's service** called inside our transaction runs in a transaction and on a connection of its own. Many at once, each holding one connection and waiting for a second, block each other until they time out, so let only one at a time do it. That is not enough when others wait for a lock that this one holds: each of them has a connection too, so limit those as well.
- **Another module's tables in our transaction:** take `baseRepository_.getFreshManager()` of its service, give it `setTransactionContext()` of the open transaction, pass it to the module's internal services in `__container__` as `manager` and `transactionManager`, and flush it. Fork it once more with `freshEventManager: true` first. All managers of a module share one event manager, and Medusa registers its subscriber there only when there is none, so that of the first write would stay and take the model events of every later one. `custom-blocks.spec.ts` tests it.
- **A module in a bundled build** can be a stand-in that loads the module at the first call of one of its methods. Until then, most of its properties are async functions, also `__container__`.
- **Models of a module** have to be in files directly in its folder `models`. Medusa makes the internal services, such as `testimonialService`, only for those that it finds there, and skips `index.*` and subfolders without a word. The models in `MedusaService({ … })` do not count for this.
- **An error in a module's loader** stops the start, and a loader can be async. `Module(name, { service, loaders })` takes them. They run before the service is created and get the module's own `container` and `options`.
- **`isMedusaService(Service)`** is false for every class, because Medusa sets the mark on instances. `Service[MedusaServiceModelObjectsSymbol]` has the models that the class was made with.
- **Empty originals:** a `null` original is never translated, but an empty string is. Store optional translated fields, such as alt text, as `""`.
- **Which fields are translatable** can be read from the model itself, so block definitions never have to repeat it.
- **Extra locales** can be added when the application starts, with `createLocales`. Two servers starting together make no duplicates, but `createLocales` fails on one of them, because the code is unique.
- **When the application starts,** Medusa runs `__hooks.onApplicationStart` of each module's service, and ignores an error in it without a word: log it there. Check the plugin's options in the service's constructor instead, where an error stops the start. Medusa adds a key `database` to them. A module's own container has no other modules, so the hook takes them from `container` in `@medusajs/framework`. It does have the store's config, as `configModule`, with every module under its name in `modules`.
- **A module with a database of its own** has `database` or `manager` in its options. Medusa also adds the shared `database` to the options of every other module, and marks those with `isSharedConnectionSymbol`.
- **Removed languages:** Medusa keeps serving their translations. Check `store.supported_locales`.

- **A relation back to the same model,** such as from an entry over a join table to another entry, is left out by Medusa's serializer, so `query.graph` gives `[undefined]` for `in_categories.category.id`. Ask for the column `in_categories.category_id`.
- **A table that got its foreign key by hand** keeps it when the model gets the relation later, but `plugin:db:generate` adds it again and its `down` drops it. Take both out of the migration by hand.
- **Raw SQL** must filter on `deleted_at is null`, or PostgreSQL cannot use Medusa's partial indexes. The list of 5,000 pages went from over 5 seconds to 0.1.
- **Sorting by name** needs `lower()`, or capitals come first.

## Workflows and errors

- **Locks:** the default lock covers one process only. Use `pg_advisory_xact_lock` for slugs.
- **Conflicts:** Medusa replaces the message of `MedusaError.Types.CONFLICT` with a general one, so send our own 409 response.

- **An error thrown in a workflow step** reaches the caller as a plain object with the same properties. `instanceof` fails, so compare its `code`.
- **`validateAndTransformBody`** makes an object schema strict, also a `looseObject`. Behind a `.transform()` it stays loose.
- **`product.deleted`** is sent once for each product, and only when the outermost workflow has succeeded. The Product Module's own methods, such as `softDeleteProducts`, do not send it. A subscriber that fails is not called again unless the event bus is set up to retry, and the log does not say for which product.
- **A scheduled job** of a plugin is a file in `src/jobs`, which Medusa runs as a workflow named `job-<name>`. It runs where the worker mode is `shared` or `worker`. With the in-memory engine each such server runs it, and the next run begins only when the one before is done. `medusaIntegrationTestRunner` runs them too, so a test can meet a run of its own at a full minute.
- **`restoreProductCategories`** fails with "ProductCategory not found" in 2.25.9, because it looks for the category without the deleted ones. So a `deleteProductCategoriesWorkflow` that fails later leaves the category deleted. Collections and products come back.
- **Request bodies** are limited to 100 KB. A route that takes a whole draft sets `bodyParser: { sizeLimit }` in `middlewares.ts`. The body is read before the login is checked, also under `/admin`, and Medusa does not export its parser for use after it.
- **A body that is nested a few thousand levels deep** is a `RangeError`, and so a `500`, in two places: where a workflow takes it as input, and where `validateAndTransformBody` writes its message about a key of a wrong type. `shallowBody` refuses it on every route of the plugin.
- **A middleware of a plugin** runs after Medusa's own checks: the login under `/admin`, and the publishable key and `locale` under `/store`. A header that it sets, such as `Cache-Control`, is on every later error too, but not on the errors of those checks.
- **`GET /store/products`** returns 50 products unless `limit` is sent, also when `id[]` names more, and says nothing of the rest but the `count`. Send as many as there are ids.
- **The `q` of a list** goes into a pattern as it is, so `%`, `_` and `\` in it mean something else unless they are escaped. Its words are looked for one by one, and each has to be somewhere: for a product in the title, subtitle or description, or in a variant's title, SKU, barcode, EAN or UPC, but not in the handle.
- **A filter with many ids** in a module's `list…` methods is slow, because MikroORM writes each value into the query: 10,000 take a quarter of a second. `$in` and `$nin` also take a list with one `raw("select jsonb_array_elements_text(?::jsonb)", [JSON.stringify(ids)])`, which takes a tenth of that. `content-product-list.spec.ts` tests it.
- **`jwtSecret`** can be a text, a `Buffer`, a `KeyObject` or an object with a private key, so code that uses it has to take them all.
- **A workflow that waits** for `setStepSuccess` goes on before that call is done, so a route that awaits it can answer with the result, or with the error of a later step. For a transaction that is over or unknown, it throws a `not_found`.
- **A module's own events** are sent after its transaction. When the event bus fails then, the step around it fails with its change stored and nothing to undo it with. This is so in Medusa's steps too.

## Admin

- **Widget zones** must be a plain string literal. With `as any`, the build drops the widget.
- **`product.details`** renders at the bottom of the product page's main column, below Medusa's own metadata and JSON, and so do its `.before` and `.after`: Medusa 2.25 puts every widget behind its own sections. Only a user can move one. Medusa keeps that under the `id` in `defineWidgetConfig`, or else under the path of the file. The page of a category has a second column, with the zone `product_category.details.side`, in 2.23.0 too; the older name with `.after` is only kept for now: 2.25.9 cuts that off, and the page of a collection has none.
- **A screen of Medusa** is loaded anew when an editor at another address leads back to it, so the element that had the focus is gone. What opened the editor has to take the focus itself once it is there again, as `return-focus.ts` does.
- **Tailwind:** the store's admin build can skip classes that only the plugin uses. Use inline styles or our own stylesheet for layout.
- **A stylesheet of the plugin** is built to a file that the store never loads. Import it with `?inline`, which gives its text, and put that in a `<style href precedence>`, as `studio-styles.tsx` does.
- **A menu label that is a translation key** needs `translationNs: "translation"` in `defineRouteConfig`. Without it, the key itself is shown.
- **The admin's language codes** can be written as `ptBR`, which `Intl` refuses with an error.
- **`RouteFocusModal.Title`** ignores `className`; use `asChild`.
- **Routes:** give each section a folder of its own, such as `routes/storefront/pages`. The splat folder `[[*]]` is not a legal name on Windows.
- **A route over another,** such as an editor over its list, is a folder that starts with `@`, as in `routes/storefront/pages/@[id]`, and the page below it renders an `<Outlet />`. React keeps a screen only within one route, so `create` is one of the values of `[id]` and has no folder of its own: with two, a new page would lose what is being typed when it gets its id.
- **Medusa's `Form`** looks for the form in the dashboard's own copy of `react-hook-form`. `Form.Control` always names a hint in `aria-describedby`, also where there is none.
- **The SDK's methods** take no `AbortSignal`; `sdk.client.fetch` does.
- **npm without a lockfile** can install a newer copy of a peer beside the one that the dashboard has pinned, and reports nothing.
- **Errors in Medusa's JS SDK** have only the `message`, `code` and `type` of the answer, and before 2.24.0 only the `message`. Our `errors` and `saved_by` are dropped; `postWithDetails` and `deleteWithDetails` keep all of it.
- **`Prompt.Action`** also calls `onOpenChange`, after its own `onClick`. Use a `Button` where closing the prompt means the opposite.
- **Drawers and focus:** a `Drawer` or `FocusModal` opened from code, without its own `Trigger`, drops the keyboard focus on closing. Remember `document.activeElement` when it opens and focus it in `onCloseAutoFocus`, after `preventDefault()`.
- **A `Drawer` that is hidden** with `visibility` while a dialog has its place comes back too late for the focus: Medusa's `duration-200` also delays that, as it applies to every property that has no transition of its own. `transition: none` on the drawer helps, and it still slides in.
- **`DropdownMenu.Trigger`** opens its menu on the arrow down key, also with Alt. A shortcut with that key has to catch it in the capture phase. The key events of an open menu also reach the React parents of its trigger, although the menu is elsewhere in the document. It opens as soon as the mouse button is down. What has a menu and can be dragged too opens it on click: its own `onPointerDown` starts the drag and then calls `preventDefault()`, in this order, because dnd-kit ignores an event that is already prevented.
- **`DropdownMenu.CheckboxItem`** closes the menu, unless its `onSelect` calls `preventDefault()`. The keyboard passes over one that is `disabled`, so give one whose reason should be read `aria-disabled` instead, and let its `onSelect` do nothing.
- **`DropdownMenu.SubMenuContent`** opens on the other side when there is no room beside the menu, but never over it. On a phone, where neither side has room, it is cut off, unless a negative `sideOffset` puts it over the menu.
- **Typing a name to confirm:** `usePrompt` has this built in, as `verificationText`. It closes before the request is sent, so it cannot show why one was refused. Our `ConfirmDialog` is built from `Prompt` and stays open.
- **`ActionMenu`** shows why an action is disabled in a tooltip, which needs a mouse. Our `PageActions` has the reason below the label.
- **Requests without a connection** wait until there is one, and do not fail, unless a query or mutation has `networkMode: "always"`.
- **`Copy`** says "Copied", in English, also when the browser refused it. Our `ChangesDialog` calls `navigator.clipboard` itself.
- **`DatePicker`** calls `onChange` while a year is typed, with the years 2, 20 and 202 first. Once it has a date, it does not follow another one in `value`, only `null`.
- **The admin's login** is a session cookie by default. With `ADMIN_AUTH_TYPE=jwt`, as in our store's `.env.template`, it is a token under `medusa_auth_token` in the browser's `localStorage`. All tabs share either one, so signing in again in one is enough for the others.
- **Medusa's logout and login** do not load the admin again. They empty the query cache, but what a module of the plugin keeps outside React stays for the next user. Our upload queue asks `/admin/users/me` before it does anything.
- **Medusa's login** goes back to the address that was opened, but without its query. A link to a filtered list shows the whole list to someone who has to sign in first.
- **Escape in an open `FocusModal` or `Drawer`** closes it whatever the element with the focus does, because it listens in the capture phase. A small form inside, such as the address of a link, belongs in a `Popover`, which is then the only one that closes. What needs the key for itself, such as a drag, holds the modal open with `preventDefault()` in its `onEscapeKeyDown`; the element with the focus still gets the key. One that opens over another takes over the key only after the next render, so an Escape right then closed both; `useEscapeOnTop` in our layout renders first.
- **dnd-kit's texts** for a screen reader are in English, and its live region has the role `status`, like the editor's line about saving. Our `Sortable` puts them in an element outside the page and tells its own.
- **`FocusModal.Header`** names its button only "Close", in English, and always shows the Esc key, also on a phone. Our `EditorHeader` is built from `FocusModal.Close` instead.
- **`toast`** shows its messages outside an open `FocusModal` or `Drawer`, which takes their clicks. With `pointer-events: auto` on `[data-sonner-toast]`, one can be dismissed, but the click counts as one outside and closes the modal too, unless `onInteractOutside` prevents it. A screen reader is not told of the message, so the modal needs a live region of its own. Without a `position`, it is where the `Toaster` puts it; at the top right it covers the header of a full-screen editor. Its `action` is a text below the message, and can be neither a link nor disabled; `toast.custom`, from 2.24.2, takes a component of our own, such as `LiveMessage`. The keyboard cannot reach a message while a modal is open, so what it offers has to be somewhere else too.
- **`Tooltip`** does not open by a tap. Where the text matters, such as the reason of a disabled button, control `open`, and call `preventDefault()` in the `onClick` that opens it, or the same click closes it. It also misses the next hover after its button was scrolled away from under the mouse, because the browser may not tell it that the mouse left. Open it in `onPointerEnter` too, but not for a touch, as our `ActionButton` does.
- **Tiptap's starter kit** has more than the server accepts: turn off what it refuses, and also `trailingNode`, which changes a text on the first click. The `start` of a numbered list is not stored.
- **Rich text undo:** Tiptap has a list of its own for each text, and Chromium one for the whole document, of all that is typed. The editor turns off Tiptap's (`undoRedo: false`) and catches Ctrl/Cmd+Z in the capture phase, so that the whole page has one list. A text that is set from outside with `setContent` loses the cursor, so our `RichTextField` puts it behind what is different. In a field of a dialog that has nothing left to undo, Chromium goes on in the form behind. `use-undo-keys.ts` puts that back.
- **Preview token renewal** must retry after a failed request, or a short loss of connection leaves the preview expired for good.
- **Left menu:** Medusa has no official way to replace it, so we don't. The plugin's menu sits inside the page (see [Navigation in the admin](product-spec.md#navigation-in-the-admin)).
- **Sidebar sub-items** need an explicit `rank`.
- **List toolbar:** the bar on Medusa's Products and Orders lists comes from `_DataTable`, which is internal and deprecated, so a plugin cannot import it. The public `DataTable` puts filter, sort and search together on the right. We build a small bar of our own from `@medusajs/ui` parts.

## Notifications

- **What Medusa keeps** of a notification is `to`, `template`, `data`, `provider_data` and the ids, for good, and its admin routes return it. It does not keep `content` with the subject, text and HTML, so personal data belongs only there.
- **`createNotifications`** throws when no provider has the channel and when the provider fails, and has stored a row by then. With an `idempotency_key`, one that was sent is not sent again, and one that failed is.
- **A database error's message has the whole query with its values,** and Medusa logs it. Where a value is personal, throw another error in its place.

## Files

- **`listFiles`** in the File Module throws unless it is filtered by id. The media library therefore needs its own table.
- **Upload progress:** Medusa's client does not report any, so the upload component sends its own request with `XMLHttpRequest`.

- **The local file provider** adds only the time in milliseconds to a file's name, so two uploads with one name at the same moment overwrite each other. Give each file a name of its own.
- **The address of a local file** starts with `http://localhost:9000/static`, unless the provider's `backend_url` says otherwise. On another port, as in the browser tests, an image is stored but not shown, so a test that looks at one answers that request itself.
- **A file's `content`** is read as base64 only when it is written exactly as Node writes it. With line breaks, without padding or as base64url, its characters are stored instead.
- **`deleteFiles`** with the S3 provider logs a failure. From Medusa 2.25.9 on it throws too, except for a file that is not there; before, nobody else learned that a file is left over.
- **`multer`** reads a file's name as Latin-1 unless `defParamCharset` is `"utf8"`. Its errors are no HTTP errors, so Medusa would answer them with a `500`. When it refuses a file, it reads the rest of the request without keeping it, and answers after that.

- **`/admin/uploads`** does not check what a file is. Use our own route with `multer` and a size limit, read the type and size from the bytes, and refuse an SVG with scripts.
- **Deleting an image:** lock its row, check its use, delete the row and only then the file. Saving content takes a shared lock on the images it uses: `for key share`, which waits for the `for update` of a delete, but not for the `for no key update` of a change to the image.
- **Local file storage** in production writes to `static` inside `.medusa/server`, and a new build empties it. Live stores need another file provider.

## Tools

- **`plugin:build`** fails when the plugin has no TypeScript file outside `src/admin`.
- **`plugin:db:generate`** needs `DB_USERNAME` and `DB_PASSWORD`.
- **A production build** has to be started inside `.medusa/server`. Started in the store's folder, Medusa does not find the built admin.
- **Medusa's starter** (2.25.7 and 2.25.8) names `@medusajs/ui` 4.3.7, older than what its dashboard needs. `npm install` then fails with `ERESOLVE` in `.medusa/server`, also without this plugin. It can also bring a package, such as `@medusajs/icons`, in an older version than Medusa itself, so the plugin's peer ranges begin at the first version of 2.23.
- **`medusa build` before 2.25.0** takes the development version of React into the admin unless `NODE_ENV` is `production`. With it, `StrictMode` runs each effect twice: a message came twice, and a new rich text lost the focus. `apps/store` sets it, and newer versions do so themselves.
- **Production mode over plain HTTP:** send `x-forwarded-proto: https`, or the admin login fails.
