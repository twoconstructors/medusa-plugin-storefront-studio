# Events and workflows

[All pages of the reference](README.md)

All names are exported from `medusa-plugin-storefront-studio/workflows`.

## React to changes

| Event | Sent when |
| --- | --- |
| `storefront_studio.entry.published` | An entry was published, also when it was live already |
| `storefront_studio.entry.unpublished` | A live entry was taken offline |
| `storefront_studio.entry.deleted` | An entry was deleted |
| `storefront_studio.placement.changed` | A homepage was set, replaced or removed |
| `storefront_studio.redirect.created`, `.updated` and `.deleted` | [A redirect](admin-api.md#redirects) was added, changed or deleted. Each has its `{ id }`, and the names are in `RedirectEvents` |
| `storefront_studio.image.updated` | An alt text of an image was changed, in any language |
| `storefront_studio.form.submitted` | A visitor sent a message through a contact form |

The events of an entry have `{ id, type, product_id, collection_id, category_id, slug, locales }`. One of the three ids is there for an entry that is for such a record of Medusa, and its `slug` is `null`: refresh the record's page. A publish that changed the address adds `previous_slug`, so that a storefront can refresh both. The `slug` of a deleted entry is `null` when it was not live.

`locales` has the addresses in other languages, as `{ locale, slug }`, with `previous_slug` when a publish changed one. It lists the languages in which the page has an address of its own, or had one before the publish. In every other language the page is, and was, at the original's address, so refresh `slug` and `previous_slug` there. Languages that are off are listed too.

The `slug` of [site settings](store-api.md#get-storecontentsettings) is always `null`, because they have no address: after an event with the `type` `settings`, refresh every page that shows them. Deleting a channel's own settings sends one too, and the default ones take over. The same goes for [menus](store-api.md#get-storecontentmenusrole), with the `type` `menu`.

`EntryEvents` has the names:

```ts
// src/subscribers/refresh-storefront.ts
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { EntryEvents } from "medusa-plugin-storefront-studio/workflows"

type EntryEvent = {
  id: string
  type: string
  product_id: string | null
  collection_id: string | null
  category_id: string | null
  slug: string | null
  previous_slug?: string
  locales: { locale: string; slug: string; previous_slug?: string }[]
}

export default async function refreshStorefront({
  event: { data },
}: SubscriberArgs<EntryEvent>) {
  for (const { slug, previous_slug } of [data, ...data.locales]) {
    for (const address of [slug, previous_slug]) {
      if (address) {
        // Tell your storefront to fetch this address again, in every language.
      }
    }
  }
  if (data.product_id ?? data.collection_id ?? data.category_id) {
    // And here to fetch the page of that product, collection or category.
  }
}

export const config: SubscriberConfig = {
  event: Object.values(EntryEvents),
}
```

It is less work to refresh all content after each event, because one page's title and address can be in a menu or a link on every other. The [example subscriber](../../apps/store/src/subscribers/refresh-storefront.ts) does that, also after Medusa's own events of products, collections, categories, sales channels and translations, and the [React package](../../packages/storefront/README.md#cached-pages) says what the storefront needs for it.

`storefront_studio.placement.changed`, which is `PlacementEvents.CHANGED`, has `{ role, sales_channel_id, entry_id, previous_entry_id }`. A `sales_channel_id` of `null` is the default homepage. `entry_id` is `null` when a channel's own homepage was removed, and `previous_entry_id` when there was none before. After it, fetch these again:

- `/`;
- the addresses of both pages, because their `is_homepage` can change;
- the default homepage's own address, when `sales_channel_id` is not `null` and either id is. The channel then stops or starts using the default, so the `is_homepage` of that page changes there too. The event does not name the page: it is in `GET /admin/content/placements`, with the `role` `homepage` and a `sales_channel_id` of `null`, if there is a default.

After a publish, fetch `/` again too when the page is a homepage.

### When an image changes

An alt text is live as soon as it is saved, on every page that uses the image. `storefront_studio.image.updated`, which is `ImageEvents.UPDATED`, says where:

```json
{
  "id": "sfimage_01…",
  "entries": [
    {
      "id": "sfentry_01…",
      "type": "page",
      "product_id": null,
      "collection_id": null,
      "category_id": null,
      "slug": "about-us",
      "locales": [{ "locale": "de-DE", "slug": "ueber-uns" }]
    }
  ]
}
```

`entries` are the live entries that use the image, with the same keys as an entry's own event, so refresh their addresses in the same way, and `/` when one of them is a homepage. It is empty when no live page uses the image. A page that got the image through Medusa's own translations is left out, as it is in `used_in`.

An upload, a new name and a delete send no event. They change nothing that visitors see, except that a deleted image goes from a page that got it through Medusa's own translations. A text that someone changes in Medusa under Settings → Translations sends none either.

### When a message arrives

`storefront_studio.form.submitted`, which is `FormEvents.SUBMITTED`, has `{ id, entry_id, entry_type, block_id, locale, sales_channel_id }`. `id` is that of the message, `locale` is `null` for the original, and `sales_channel_id` is `null` when it is not known. What the visitor wrote is not in it, because an event bus can keep its events long after the message was deleted. Read it with the service, which returns `undefined` for a message that is gone:

```ts
import { STOREFRONT_STUDIO_MODULE } from "medusa-plugin-storefront-studio/modules/storefront-studio"

const message = await container
  .resolve(STOREFRONT_STUDIO_MODULE)
  .findFormMessage(data.id)
```

The constant is `"storefrontStudio"`, the name of the plugin's module. `findFormMessage` is the only method of its service that is [public](../../packages/plugin/README.md#public-api).

## Check a page before it is published

The publish workflow has a hook, `validate`. It gets the entry's `id` and `type` and the `content` that is about to go live: `title`, `slug`, `sales_channel_ids`, `fields`, `translations` and `blocks`, as a save sends them. Throw a `MedusaError` to stop the publish; nothing is changed then. Medusa allows one handler for each hook.

```ts
// src/workflows/hooks/validate-entry.ts
import { MedusaError } from "@medusajs/framework/utils"
import { storefrontStudioPublishEntryWorkflow } from "medusa-plugin-storefront-studio/workflows"

storefrontStudioPublishEntryWorkflow.hooks.validate(async ({ type, content }) => {
  if (type === "page" && content.fields.seo_title === "") {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Add an SEO title before you publish."
    )
  }
})
```

## Check a form message before it is stored

`storefrontStudioSubmitFormWorkflow` has a hook `validate` too, for a captcha or a rule of your own. It gets the `place` of the form, with its `entry_id` and `block_id`, the `fields` with the visitor's `name`, `email` and `message`, and the `additional_data` that your storefront sent beside them. Throw a `MedusaError` to refuse the message: nothing is stored, and the storefront gets the error's message, so leave out of it what a visitor should not read. What the trap caught and what has wrong fields does not reach the hook. [The limit of the form](options.md#the-limit-of-a-form) is counted after it, so a visitor who gets a `429` has used the token of a captcha and needs a new one to send again.

```ts
// src/workflows/hooks/validate-form-message.ts
import { MedusaError } from "@medusajs/framework/utils"
import { storefrontStudioSubmitFormWorkflow } from "medusa-plugin-storefront-studio/workflows"
import { isSolved } from "../../lib/captcha"

storefrontStudioSubmitFormWorkflow.hooks.validate(async ({ additional_data }) => {
  if (!(await isSolved(additional_data?.captcha))) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Solve the captcha first.")
  }
})
```

`isSolved` is your own code, which asks the captcha's service. To have the shape of `additional_data` checked before the hook, name it with [`additionalDataValidator`](https://docs.medusajs.com/learn/fundamentals/api-routes/additional-data) for the route `/store/content/forms/:entry_id/:block_id`, as for Medusa's own routes.

## Other workflows

Every change of content is a workflow. Use them, and not the plugin's service, to change content from your own code: they check it and send the events. Their `input` has a type, which your editor shows.

| For | Workflows |
| --- | --- |
| Drafts | `storefrontStudioCreateEntryWorkflow`, `storefrontStudioSaveDraftWorkflow`, `storefrontStudioDuplicateEntryWorkflow`, `storefrontStudioRestoreVersionWorkflow` |
| What is live | `storefrontStudioPublishEntryWorkflow`, `storefrontStudioUnpublishEntryWorkflow`, `storefrontStudioDeleteEntryWorkflow` |
| [Schedules](admin-api.md#publish-at-a-time) | `storefrontStudioScheduleEntryWorkflow`, `storefrontStudioCancelScheduleWorkflow`, `storefrontStudioChangeEndWorkflow` |
| [Homepages](admin-api.md#homepages) | `storefrontStudioSetPlacementWorkflow`, `storefrontStudioRemovePlacementWorkflow`, `storefrontStudioRemoveChannelPlacementsWorkflow` |
| [Images](admin-api.md#images) | `storefrontStudioUploadImageWorkflow`, which takes the file in base64, `storefrontStudioSaveImageWorkflow`, `storefrontStudioDeleteImageWorkflow` |
| [Redirects](admin-api.md#redirects) | `storefrontStudioCreateRedirectsWorkflow`, `storefrontStudioUpdateRedirectsWorkflow` and `storefrontStudioDeleteRedirectsWorkflow`, which each take several at once, and `storefrontStudioImportRedirectsWorkflow`, which [waits to be confirmed](admin-api.md#import-redirects-from-a-file) |
| [Form messages](admin-api.md#form-messages) | `storefrontStudioSubmitFormWorkflow`, which does not check whether the form is live, `storefrontStudioDeleteFormMessageWorkflow`, `storefrontStudioDeleteFormMessagesWorkflow` for several, and `storefrontStudioDeleteOldFormMessagesWorkflow`, which deletes what is past [`keepDays`](options.md#how-long-messages-are-kept) |
| What is gone in Medusa | `storefrontStudioDeleteChannelEntryWorkflow`, `storefrontStudioDeleteRecordEntryWorkflow`, `storefrontStudioDeleteProductDescriptionWorkflow`, `storefrontStudioRemoveProductWorkflow`, all below |

### After something was deleted in Medusa

`storefrontStudioDeleteChannelEntryWorkflow` deletes the [site settings](admin.md#site-settings) of a sales channel that is gone. The plugin runs it by itself for each channel that is deleted in Medusa. Run it only for settings that were left over after an error. The server's log then names the channel:

```ts
const { result } = await storefrontStudioDeleteChannelEntryWorkflow(container).run({
  input: { role: "settings", sales_channel_id: "sc_01…" },
})
```

`result.deleted` is what was deleted, or `null`. It does nothing while the channel exists, and refuses a `role` such as `homepage`, whose page is not the channel's own.

`storefrontStudioDeleteRecordEntryWorkflow` does the same for what is for a product, a collection or a category that is gone. Its `input` is `{ type: "category", record_id: "pcat_01…" }`, with the id that the log names. `storefrontStudioDeleteProductDescriptionWorkflow` is the same for a product alone, with `{ product_id: "prod_01…" }`. It is from before collections and categories could have content, and stays for stores that use it. In new code, take the one for all three.

`storefrontStudioRemoveProductWorkflow` takes a product that is gone out of everything that is live, and returns `{ entry_ids }` with the entries that had it. Drafts keep it, with a warning. The plugin runs it for each product that is deleted in Medusa. Its `input` is `{ product_id: "prod_01…" }`.
