/** The npm package name, as a store lists it under `plugins` in its Medusa config. */
export const PLUGIN_NAME = "medusa-plugin-storefront-studio"

/** Every table the plugin creates starts with this. */
export const TABLE_PREFIX = "storefront_studio_"

/** What the permissions on content are called in a store with Medusa's roles. */
export const CONTENT_RESOURCE = "storefront_content"

/** What a role needs to open content at all. */
export const READ_CONTENT = `${CONTENT_RESOURCE}:read`

/** And for the library, the form messages and the products, which are Medusa's own. */
export const READ_IMAGES = "file:read"
export const READ_MESSAGES = "customer:read"
export const READ_PRODUCTS = ["product:read", READ_CONTENT]
