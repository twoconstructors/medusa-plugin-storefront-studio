# Your own blocks

[All pages of the reference](README.md)

A block of your own has a model in a module of your store and a definition in the plugin's options. The definition gives it a form in [the editor](admin.md#the-editor) and the checks on the server, so it needs no admin code. It is translated, previewed, published and returned by the Store API like the plugin's own blocks. This guide makes a Testimonial, a quote with a name and a photo.

[The example store](../../apps/store/src/modules/blocks) has this block, and a Team with a list of members. [The example storefront](../../apps/storefront/components) has a component for both.

## 1. Write the model

`blockColumns` adds the columns that every block needs, and takes the prefix of the block's ids:

```ts
// src/modules/blocks/models/testimonial.ts
import { model } from "@medusajs/framework/utils"
import { blockColumns } from "medusa-plugin-storefront-studio/blocks"

export const Testimonial = model
  .define("testimonial", {
    ...blockColumns("testi"),
    quote: model.text().translatable(),
    author: model.text().translatable().default(""),
    photo: model.text().translatable().default(""),
  })
  .indexes([{ on: ["entry_id"] }])
```

Mark a text, an image and a link `translatable()` now if visitors should see them in their language: [doing it later](#add-a-translatable-field-later) takes a script. An optional one needs `.default("")`.

- **A model's name and its id prefix** must be its own in the whole store, or Medusa's cache and its translations mix the two models up. A prefix has only lower-case letters and digits. One that a model of the plugin or of another of your blocks has stops the server. One that a model of Medusa or of another module has, such as the name `product` or the prefix `prod`, is only logged as an error when the server has started, so look in the log after you add a block. A module that does not tell Medusa its names or prefixes is not checked.
- **A column that has no field** in the definition needs `.nullable()` or a `.default()`, and a `belongsTo` relation needs `.nullable()`, because nothing fills them in.

## 2. Add it to a module

Put the model in [a module](https://docs.medusajs.com/learn/fundamentals/modules) of your store, here `blocks`, in a file directly in the module's folder `models`. Medusa looks for models only there: it skips subfolders and files with the name `index`. The module's service names every model of your blocks and their lists:

```ts
// src/modules/blocks/service.ts
import { MedusaService } from "@medusajs/framework/utils"
import { Testimonial } from "./models/testimonial"

export default class BlocksService extends MedusaService({ Testimonial }) {}

// src/modules/blocks/index.ts
import { Module } from "@medusajs/framework/utils"
import BlocksService from "./service"

export default Module("blocks", { service: BlocksService })

// medusa-config.ts
modules: [{ resolve: "./src/modules/blocks" }],
```

The plugin reads and writes the blocks of all pages through that module, so a model that is missing in the folder or in the service stops the server.

## 3. Create its table

```sh
npx medusa db:generate blocks
npx medusa db:migrate
```

The first command writes the migration, which belongs in your repository. The second one runs it, here and on every server.

## 4. Register the block

Add the definition to the plugin's options in `medusa-config.ts`:

```ts
import { defineBlock, field } from "medusa-plugin-storefront-studio/blocks"
import { Testimonial } from "./src/modules/blocks/models/testimonial"

// in the plugin's options
blocks: [
  defineBlock({
    type: "testimonial",
    label: "Testimonial",
    description: "A quote with a name and photo",
    module: "blocks",
    model: Testimonial,
    fields: {
      quote: field.textarea({ required: true }),
      author: field.text({ label: "Name" }),
      photo: field.image(),
    },
  }),
],
```

- **`type`** is what the block is called in the API. It has lower-case letters, digits and underscores, and cannot be that of one of the plugin's own blocks.
- **`label` and `description`** are what editors see. The description can be left out.
- **`module`** is the name of the module with the model. It has to use the store's own database.
- **`fields`** are in the order of the form. Each has the name of its column, and a label that is made from the name unless you give one.
- **`together`** can name groups of fields that must be all filled in or all empty to publish, as `[["button_label", "button_link"]]`.

| Field | Column |
| --- | --- |
| `field.text()`, `field.textarea()`, `field.richText()`, `field.image()`, `field.link()` | `model.text()`, with `.translatable()` when it can be translated |
| `field.select({ options })`, `field.collection()` | `model.text()` |
| `field.date()` | `model.text()`. It is a day without a time, stored as `2027-01-31` |
| `field.products()` | None: the plugin keeps the products of live content in a table of its own. A column with the field's name stops the server |
| `field.number({ min, max, default })` | `model.number()` |
| `field.boolean()` | `model.boolean()` |
| `field.list({ itemLabel, model, fields })` | None: its items have a model of their own |

A wrong definition stops the server with a message that names it. When it starts, the block is under **Your blocks** in the editor's drawer. All blocks of your own have the same icon and drawing there, so the description tells them apart.

The model of a list's items is in the same module, and has `itemColumns` in place of `blockColumns`:

```ts
export const TeamMember = model
  .define("team_member", {
    ...itemColumns("teammember"),
    name: model.text().translatable(),
  })
  .indexes([{ on: ["entry_id"] }])

// in the fields of the block
members: field.list({
  itemLabel: "Member",
  model: TeamMember,
  fields: { name: field.text({ required: true }) },
}),
```

When a page is published, taken offline or deleted, the module's own model events are sent, such as `blocks.testimonial.created`. Do not write these tables yourself: the next publish replaces what is in them.

## 5. Render it in your storefront

A block without a component is left out of the page, also in the preview. With `medusa-storefront-studio-react`, write a component for its `fields` and add it under the block's type:

```tsx
import { ContentBlocks, type Block, type Image } from "medusa-storefront-studio-react"

type TestimonialFields = { quote: string; author: string; photo: Image | null }

const Testimonial = ({ fields }: Block<TestimonialFields>) => (
  <figure>
    <blockquote>{fields.quote}</blockquote>
    <figcaption>{fields.author}</figcaption>
  </figure>
)

<ContentBlocks blocks={entry.blocks} components={{ testimonial: Testimonial }} />
```

[Its README](../../packages/storefront/README.md#your-stores-own-blocks) has the type of each kind of field. A storefront without React reads the same `fields` from [the Store API](store-api.md#read-content-in-a-storefront).

## Add a translatable field later

A new field needs its column in the model, its line in the definition and a migration. Give the column a default, because there are rows already:

```ts
company: model.text().translatable().default(""),
```

Medusa stores once which fields of a table can be translated, when it first sees the table. So a translatable field that comes later also needs a script, or visitors get its original in every language, although the editor saves the translations. Add it in the same change:

```ts
// src/migration-scripts/translate-testimonial-company.ts
import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

export default async function translateTestimonialCompany({
  container,
}: {
  container: MedusaContainer
}) {
  const translation = container.resolve(Modules.TRANSLATION)
  // By the name of the model, which for a list is that of its items.
  const [settings] = await translation.listTranslationSettings({
    entity_type: "testimonial",
  })
  // Without settings, the next start stores all fields of the model.
  if (settings && !settings.fields.includes("company")) {
    await translation.updateTranslationSettings({
      id: settings.id,
      entity_type: settings.entity_type,
      fields: [...settings.fields, "company"],
    })
  }
}
```

`npx medusa db:migrate` runs it after the migrations, once in each database. Medusa remembers a script by the name of its file alone, so give it one that no other script in your store or its plugins has.

## Switch off, change or remove a block

`disabledBlocks` in the plugin's options switches blocks off, the plugin's own or yours, by their `type`:

```ts
disabledBlocks: ["call_to_action"],
```

Nobody can add such a block any more, also not by duplicating one. The ones on pages stay: they can be edited, moved, translated and published, a page can be duplicated with them, and visitors see them. A type that does not exist stops the server.

**Before you change a block that is in use:**

- **Add a field rather than change the kind of one.** A value of another kind, such as a text in a field that is a list of products now, does not fit, and an editor has to replace it on each page.
- **Give a block that needs another table a new type,** and switch the old one off. Do not give the same type another model, and do not rename its model or that of its list. Medusa keeps translations under the name of the model, so visitors would get the original in every language, and the next publish of each translated page would be refused with `changed_in_medusa`.

When you change or remove a definition, nothing that editors wrote is lost. Images are the exception: one that only a block or a field that is gone uses no longer counts as used, so someone can delete it for good. What a page has already and the definition no longer allows can stay in its draft, but it cannot be added or changed:

| What changed | Saving | Publishing | Your storefront |
| --- | --- | --- | --- |
| The block is gone | Keeps it, with a warning | Is refused until the block is removed | Does not get the block |
| A field is gone | Keeps its value, with a warning | Goes through without the field | Does not get the field |
| A value does not fit its field any more, such as a text in a field that is a link now | Keeps it, with a warning | Is refused until the value is changed | Gets an empty value |

The editor shows all of it, to copy, replace or take out ([the editor](admin.md#the-editor)). Restoring a version works like saving. A duplicate leaves out blocks and lists that are gone. When you bring the definition back, everything that was kept works again. If its model was gone too, Medusa has switched its translations off: switch them on again in Medusa's translation settings.

**Before you bring a definition back,** look for pages that lost the block in the meantime. The plugin cannot reach the table of a block that is gone, so a publish without the block leaves its rows there. Once the definition is back, visitors see those blocks again until the page is published again. Delete the rows of these pages from the block's table, from those of its lists, and from `storefront_studio_product_in_entry` by their `reference_id`, which is the id of the block or the item, before the server starts with the definition. Otherwise publish the pages right after it: a publish before it does not help. A value that was taken out of a field while the field was gone shows again in the same way.

For the same reason, the rows would stay after you remove a definition for good. **To retire a block safely:**

1. Name it in `disabledBlocks`, so that nobody adds it any more.
2. Take it off your pages and publish them. While a live page has it, its table has a row with the `entry_id` of that page.
3. When the table is empty, remove the definition, and then the component from your storefront.
4. Remove the model from the module, and create and run the migration that drops the table.

An earlier version of a page still has the block. After restoring one, the editor says that the block is gone, and it has to be removed before the page can be published.
