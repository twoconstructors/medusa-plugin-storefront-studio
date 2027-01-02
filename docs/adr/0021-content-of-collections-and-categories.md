# 0021. Content of collections and categories

- Status: accepted
- Date: 2027-01-01
- Supersedes: none

## Context

The page of a collection or a product category needs more than its products: an introduction, a banner, questions. Medusa has a plain description for a category and none for a collection. Products have a rich description already ([0013](0013-product-descriptions.md)), and what was built for them was written for products by name.

## Decision

**The types `collection` and `category`** describe a record of Medusa as `product` does, by the rules of [0013](0013-product-descriptions.md): one entry for each record, made by a create that takes the record's id, with a title, an address and channels that stay the record's, and deleted with it. Each has a table with one field, `description`.

**The description is optional,** unlike a product's: a banner or a grid of products alone is a common page of a collection. An empty one is `null` in the Store API, and a storefront then shows Medusa's own text, if there is one.

**The keys `collection_id` and `category_id`** stand beside `product_id` in every entry, event and "Used in" of an image, and are `null` where they do not apply. What a create takes is the one of its type. A save with a title, an address or channels is refused with `belongs_to_collection` or `belongs_to_category`.

**The first draft** of a category comes from Medusa's plain description and its translations. That of a collection is empty.

**The Store API** has `GET /store/content/collections/:collection_id` and `GET /store/content/categories/:category_id`, in the shape of the route for products. A collection is visible to every key as long as it is there, because Medusa gives it no status and no channels. A category is visible while it and all above it are active and not internal, as for links ([0015](0015-menus-and-links-to-content.md)). The preview needs only that the record is there, and a form in the blocks that it is visible.

**When one is deleted,** the subscriber that deletes a product's description deletes this too, by the same rules. `storefrontStudioDeleteRecordEntryWorkflow` can be run again for what was left over; the one for products stays and runs it.

**In the admin,** each has a section on Medusa's own page of the record, which opens the editor, and no list of ours: Medusa's lists have them already, and there are few. What the section needs comes from `GET /admin/content/collections/:id` and `GET /admin/content/categories/:id`, which ask for Medusa's permission and tell of the record and its entry. Their address on a storefront comes from the option `paths` alone, without one for each storefront as products have.

**The permission** to create one is Medusa's own to read collections or categories. A name or an address of one, in "Used in" and for a link, asks for the same. `storefront_content` is needed too, also to read one ([0026](0026-a-permission-for-content.md)). Amended 2027-01-02 (D32).

## Consequences

- A kind of record that is added later needs a line in `definitions/records.ts`, a type, and what Medusa has for finding it, its name and who can see it.
- Every answer with an entry has two more keys.
- A category that is hidden or moved hides its content at once, but sends no event of the plugin. A storefront that caches follows Medusa's events too.
- When a workflow of Medusa deletes a category and fails later, Medusa neither brings the category back nor says that it is gone. Its content stays stored, where nobody sees it, until the workflow above is run for it.

## Alternatives

- One key `record_id` for every kind: declined, because it has to be read together with the type, and `product_id` is published already.
- A required description: declined; asking for it later would refuse what stores have, and dropping it later would surprise a storefront that reads it.
- Fields for search engines: left out, as for products. They can be added later, empty at first.

## Rules

The rules that follow from this record are in [api.md](../../.claude/rules/api.md) and [content.md](../../.claude/rules/content.md), each with the number of its records.
