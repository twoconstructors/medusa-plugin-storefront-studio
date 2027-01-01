---
paths:
  - "packages/storefront/**"
  - "apps/storefront/**"
  - "apps/store/integration-tests/hosting/**"
  - "packages/plugin/src/admin/components/preview.tsx"
---

# Rules: The React package, the example storefront and the preview

The numbers at the end of a rule are its records in `docs/adr`. Open one when the line is not enough.

- **Preview messages.** Send to the other window's exact origin, and check origin and window on receipt. Do not loosen the frame's `sandbox`. Add message types; do not change the ones there are. (0009)
- **Storefront package.** Keep React its only dependency, render on the server without state or effects, and put what needs the browser in the preview's entry point. Leave out unknown block types, and never render raw HTML. It loads no products. Framework code belongs in `apps/storefront`. (0010, 0004, 0009)
- **Default SEO texts.** Leave it to the storefront to use the settings' texts for a page, and never return them as the page's own. (0014)
- **Hosting check.** Run `pnpm test:hosting` before a release that changes the preview, the example storefront's headers or the version of Next.js, and keep it out of the gate. (0017, 0009)
