# Roadmap

What comes next, in which order, and what can be built at the same time. What is done is in [SHIPPED.md](SHIPPED.md), and what each thing should do is in the [product spec](../product-spec.md).

## Second release

D19 to D23 are built and [done](SHIPPED.md): redirects and nested pages, custom content types, content on collections and categories, the blog, and the looks that were drawn for them. They are together on the branch `development`, where the owner tries them out. What is left is the merge into `main` and the release: 0.2.0 was planned after D21, and 0.3.0 for the blog. Before the release, `pnpm test:hosting` runs on the owner's computer.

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
