# Your own content types

[All pages of the reference](README.md)

Beside pages, a store can have entries of other types, such as shop locations, events or recipes. A content type of your own has a model in a module of your store and a definition in the plugin's options, as [a block of your own](blocks.md#your-own-blocks) has. It then has a list and [an editor](admin.md#the-editor) under **Your content** in the Storefront section, with drafts, history, translations, sales channels and a preview, routes in the Store API, and links that lead to its entries. This guide makes shop locations.

[The example store](../../apps/store/src/modules/locations) has this type, and [the example storefront](../../apps/storefront) has its pages.

## 1. Write the model

`entryColumns` adds the columns that every type needs, and takes the prefix of the ids:

```ts
// src/modules/locations/models/shop-location.ts
import { model } from "@medusajs/framework/utils"
import { entryColumns } from "medusa-plugin-storefront-studio/content-types"

export const ShopLocation = model
  .define("shop_location", {
    ...entryColumns("shoploc"),
    address: model.text().translatable(),
    photo: model.text().translatable().default(""),
    opened_on: model.text().default(""),
  })
  .indexes([{ on: ["entry_id"], unique: true }])
```

The title, the address of the page, the sales channels and the languages are the plugin's, so they have no column here. The model of a list's items has `entryItemColumns` in place of `entryColumns`, and an index on `entry_id` that is not unique.

What [the guide for blocks](blocks.md#1-write-the-model) says of `translatable()`, `.default("")`, names, prefixes and columns without a field goes for a content type too, and so do its steps for [the module](blocks.md#2-add-it-to-a-module) and [the table](blocks.md#3-create-its-table).

## 2. Register the type

```ts
import {
  defineContentType,
  field,
} from "medusa-plugin-storefront-studio/content-types"
import { ShopLocation } from "./src/modules/locations/models/shop-location"

// in the plugin's options
contentTypes: [
  defineContentType({
    type: "shop_location",
    label: "Shop location",
    plural: "Shop locations",
    path: "/locations/:slug",
    module: "locations",
    model: ShopLocation,
    fields: {
      address: field.textarea({ label: "Street address", required: true }),
      photo: field.image(),
      opened_on: field.date({ label: "Open since" }),
    },
  }),
],
```

- **`type`** is what the type is called in the API, in links and in the admin's addresses. Never change it. It starts with a lower-case letter and has only those, digits and underscores. It cannot be one of the plugin's own types, `collection` or `category`, which the plugin keeps for itself, or `address`, `heading`, `http`, `https`, `mailto` or `tel`.
- **`label` and `plural`** are what editors call one entry and several.
- **`path`** is where your storefront has the page of an entry, in the form of [the option `paths`](options.md#paths) and with `:slug`. No other content can have the same one.
- **`fields`** are [those of a block](blocks.md#4-register-the-block). `{}` is enough for a type with a title and blocks only.
- **`hasBlocks: false`** makes a type without blocks. With blocks is the default.
- **`module`, `model` and `together`** are as for a block.

The fields are under **Content** in the editor, above the blocks. Only four names have another place: `seo_title`, `seo_description`, `seo_image` and `hide_from_search` are under **Settings**, as those of a page. Give a type these fields when your storefront uses them, and the same code can write the metadata of both. [The example's config](../../apps/store/medusa-config.ts) has them.

A wrong definition stops the server with a message that names it.

## 3. Show it in your storefront

[`GET /store/content/entries/shop_location/:slug`](store-api.md#get-storecontententriestypeslug) returns one entry and [`GET /store/content/entries/shop_location`](store-api.md#get-storecontententriestype) the list, with the fields of your definition under `fields`. The list comes with the last published first, and cannot be filtered or sorted by your fields. The preview page gets entries of this type too: [what it reads](preview.md#preview-a-draft) has the `type`. With React, [its README](../../packages/storefront/README.md#your-stores-own-content-types) has the types.

## Change or remove a type

A field of a type can be added, changed and removed [as that of a block](blocks.md#switch-off-change-or-remove-a-block), also with the script for [a translatable field](blocks.md#add-a-translatable-field-later) that comes later.

When a type that had blocks gets `hasBlocks: false`, the blocks of its entries stay in the draft until an editor takes them out, and the entry cannot be published before. Your storefront does not get them any more, at once.

When a type's definition is gone, its entries stay stored, and work again when it comes back. If its model was gone too, switch its translations on again in Medusa's translation settings. Until then they are not in the admin and not in the Store API, and a link to one leads nowhere. **To remove a type for good,** delete its entries first, and then the definition, the model and the table: without the definition, the plugin cannot reach the table.
