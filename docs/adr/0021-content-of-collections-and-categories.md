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

**The permission** to create one is Medusa's own to read collections or categories.

## Consequences

- A kind of record that is added later needs a line in `definitions/records.ts`, a type, and what Medusa has for finding it, its name and who can see it.
- Every answer with an entry has two more keys.

## Alternatives

- One key `record_id` for every kind: declined, because it has to be read together with the type, and `product_id` is published already.
- A required description: declined; asking for it later would refuse what stores have, and dropping it later would surprise a storefront that reads it.
- Fields for search engines: left out, as for products. They can be added later, empty at first.

## Rules

The rules that follow from this record are in [api.md](../../.claude/rules/api.md) and [content.md](../../.claude/rules/content.md), each with the number of its records.
