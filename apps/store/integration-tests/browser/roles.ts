/** A store with Medusa's roles, as far as the admin can tell. */
import type { Page } from "@playwright/test"

/** All that a role can be allowed to do with content. */
export const ALL_OF_CONTENT = ["read", "create", "update", "delete"].map(
  (operation) => `storefront_content:${operation}`
)

/** What an editor of content needs of Medusa's own things. */
export const MEDUSAS = ["file:read", "customer:read", "product:read", "product_category:read", "sales_channel:read"]

/**
 * Medusa's roles need a licence key, so the store of the tests has none. This answers
 * the two requests with which the admin asks what the user may do, and refuses what
 * the content API then would.
 */
export async function actAs(page: Page, permissions: string[]): Promise<void> {
  await page.route(/\/admin\/modules(\?|$)/, async (route) => {
    const answer = await route.fetch()
    if (!answer.ok()) {
      // Before the login.
      return route.fulfill({ response: answer })
    }
    const { modules } = await answer.json()
    await route.fulfill({
      response: answer,
      json: { modules: [...modules, { key: "rbac" }] },
    })
  })
  await page.route(/\/rbac\/me\/permissions(\?|$)/, (route) =>
    route.fulfill({
      json: {
        permissions,
        roles: [{ id: "role_1", name: "Editor" }],
        covered_roles: ["Editor"],
      },
    })
  )
  if (!permissions.includes("storefront_content:read")) {
    await page.route(
      /\/admin\/content\/(?!images|form-messages)/,
      (route) =>
        route.fulfill({
          status: 403,
          json: {
            type: "forbidden",
            message:
              "Insufficient permissions. Required policies: storefront_content:read",
          },
        })
    )
  }
}
