/** Read when they are used, so that a build needs none of them. */
export const medusaUrl = () => setting("MEDUSA_URL")
export const adminUrl = () => setting("MEDUSA_ADMIN_URL")
export const publishableKey = () => setting("MEDUSA_PUBLISHABLE_KEY")

function setting(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} is not set. See apps/storefront/.env.template.`)
  }
  return value
}
