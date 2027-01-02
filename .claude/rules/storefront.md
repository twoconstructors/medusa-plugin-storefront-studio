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
- **Storefront package.** Keep React its only dependency, render on the server without state or effects, and put what needs the browser in `/preview`, or in `/connect` without React. What loads content takes the client from the storefront. Leave out unknown block types, and never render raw HTML. It loads no products. Framework code belongs in `apps/storefront`. (0010, 0004, 0009)
- **Hosting check.** Run `pnpm test:hosting` before a release that changes the preview, the example storefront's headers or the version of Next.js, and keep it out of the gate. (0017, 0009)
- **Example storefront.** Each route is once in `app/[locale]`, and gets the language from `visitorLocale()`; only `proxy.ts` reads it from the address. A new page gives `SiteFrame` its `languages` and its metadata the `alternatesOf`, both from `lib/versions.ts`. Ask Medusa with the SDK. (0010)
