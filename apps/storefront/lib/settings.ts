/** Read when they are used, so that a build needs none of them. */
export const medusaUrl = () => address("MEDUSA_URL")
export const adminUrl = () => address("MEDUSA_ADMIN_URL")
export const publishableKey = () => setting("MEDUSA_PUBLISHABLE_KEY")
/** Where visitors open this storefront, or `null` when it is not set. */
export const siteUrl = () =>
  process.env.STOREFRONT_URL ? address("STOREFRONT_URL") : null
/** The language of the originals, or `null` when it is not set. */
export const defaultLocale = () => process.env.DEFAULT_LOCALE || null
/** `""` for a storefront that caches nothing. */
export const revalidateSecret = () => process.env.REVALIDATE_SECRET ?? ""

const HELP = "See apps/storefront/.env.template."

function setting(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} is not set. ${HELP}`)
  }
  return value
}

/** `localhost:9000` is an address too, but one of the scheme `localhost:`. */
function address(name: string): string {
  const value = setting(name)
  if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) {
    throw new Error(
      `${name} must be an address that starts with https:// or http://. ${HELP}`
    )
  }
  return value
}
