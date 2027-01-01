# Roadmap

What comes next, in which order, and what can be built at the same time. What is done is in [SHIPPED.md](SHIPPED.md), and what each thing should do is in the [product spec](../product-spec.md).

## Third release, 0.3.0

| | Delivers | Waits for | Migration |
| --- | --- | --- | --- |
| D27 | Version note in Site settings | the drawn screens | no |

D24, D25, D26 and D28 are in `development`. D27 goes there last, and merges `development` into itself before its gate. After the last merge, the combination gets a review of its own.

**Screens first.** The screens of D27 are drawn in the "Storefront Studio screens" artifact, and the owner confirms them before they are built. What has no screen can start before that.

**Medusa's patterns** ([0023](../adr/0023-medusas-patterns-first.md)) were looked up in 2.25.9. Each lane's plan names them, and where it differs.

### D27. Version note

Medusa has nothing to follow: `GET /admin/plugins` has names only.

1. **One card in Site settings** with the installed version, a newer one and the changelog. The server asks npm at most once a day and only when the screen is opened, sends nothing but the package's name, and `updateCheck: false` turns it off.

## Later

- "Used on these pages" on a product, from the table of D28
- A page tree with parents, in place of typed addresses with slashes
- Content in Medusa's store search
- Blocks nested inside other blocks
- Support for Medusa's own roles, never required
- A rate limit or captcha for forms, if the trap field is not enough
