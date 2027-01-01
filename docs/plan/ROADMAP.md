# Roadmap

What comes next, in which order, and what can be built at the same time. What is done is in [SHIPPED.md](SHIPPED.md), and what each thing should do is in the [product spec](../product-spec.md).

## Second release

| | Delivers | Waits for | Release |
| --- | --- | --- | --- |
| D19 | Redirects and nested pages | nothing | 0.2.0 |
| D20 | Custom content types | nothing | 0.2.0 |
| D21 | Content on collections and categories | D20, for its editor step | 0.2.0 |
| D22 | Blog | D20 | 0.3.0 |

D19, D20 and D21 are built side by side and merged in this order. Each merges `main` into itself before its gate, and makes its migration again when another one was merged first. Expect conflicts in `service.ts`, `entry-editor.tsx`, `store-entry.ts`, `en.json` and the plugin's README.

D20 comes before the blog, because the list, the editor, paths and links are made for pages only. A post then needs mostly its own fields.

### D19. Redirects and nested pages

1. **Old addresses:** a table keeps each address, by language, that an entry stops using, through a publish or an unpublish. A migration script fills it from the published versions that are there.
2. **A store route** gives the current address for an old one. A storefront asks it after a `404`, which stays as it is. A live entry wins over an old address, and one that is offline gets no redirect.
3. **Slashes in an address,** such as `about/team`: the check, the address field, and a warning for an address that another type's path hides.
4. **The example storefront** redirects, and the editor's Settings tab lists the old addresses.

Not in it: redirects that an editor types, and a page tree with parents. The address stays one text, so a tree can still be added.

### D20. Custom content types

1. `defineContentType`, checked at the start as `defineBlock` is. It refuses the names of the plugin's own types, also of those to come: `collection`, `category`, `post` and `post_category`.
2. Publishing, versions, translations and deleting with the type's table in the store's module.
3. A path for each type, and links to its entries from menus and blocks.
4. A field of the kind `date`.
5. One list for any type, under "Your content".
6. The editor and the preview for any type, with or without blocks.
7. Shop locations as the example in `apps/store` and `apps/storefront`, and the guide.

### D21. Content on collections and categories

1. The types `collection` and `category`, which describe a record of Medusa as `product` does. What is written for products by name becomes general first.
2. Store routes and the preview. A category is shown only when it and all above it are active and not internal.
3. Deleting with the collection or the category.
4. A section on Medusa's page of each, and the editor, after D20 is merged. There is no list of its own at first.
5. The example storefront and the guide.

### D22. Blog

1. The types `post` and `post_category`, and the categories of a post.
2. Store routes: by the post's own date, newest first, with paging and a filter by category. `published_at` changes with every publish, so it cannot be that date.
3. Deleted and unpublished categories.
4. The list of posts.
5. The editor of a post: excerpt, cover, author, date and categories.
6. The list of categories, and their editor: that of a page without blocks, with languages, channels, SEO fields and history, in place of the drawer that was drawn.
7. A blog in the example storefront, and the guides.

## Candidates for a third release

- A page tree with parents, in place of typed addresses with slashes
- Medusa 2.23 and 2.24: run all tests on them, and lower the plugin's minimum version if they pass. 2.22 and older have React 18 in the admin and are left out

## Later

- Redirects that an editor types
- Scheduled publishing
- Content in Medusa's store search
- Blocks nested inside other blocks
- Support for Medusa's own roles, never required
- A rate limit or captcha for forms, if the trap field is not enough
