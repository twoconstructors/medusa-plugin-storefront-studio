# Security

## Report a hole

**Please do not open an issue for it,** because everyone can read those. [Report it in private on GitHub](https://github.com/twoconstructors/medusa-plugin-storefront-studio/security/advisories/new), which only the maintainers can read. If GitHub does not show you that form, open an issue that says only that you have something to report, and we give you a private way.

Say which version of the plugin and of Medusa you use, what somebody could do with the hole, and the steps to see it. Please give us time to publish a fix before you write about it in public. We name you in the changelog if you want that.

## Which versions get a fix

Both packages, `medusa-plugin-storefront-studio` and `medusa-storefront-studio-react`, are a beta. Only the newest version on npm gets fixes. One is in the [changelog](CHANGELOG.md), with what to do.

## What belongs here

- Reading or changing content, drafts, form messages or images without the permission for it, also with a token of the preview after it has expired or for another entry
- Code that runs in the admin or in a storefront from what somebody typed, pasted or uploaded, such as an SVG or a link
- A way around the [limit of a contact form](docs/reference/options.md#the-limit-of-a-form), or a request that stops the server

A hole in Medusa itself goes [to Medusa](https://github.com/medusajs/medusa/security/policy).

What a live store has to do by itself, such as a limit for each visitor in front of the contact form, is in [the guide for developers](docs/guides/developers.md#6-go-live).
