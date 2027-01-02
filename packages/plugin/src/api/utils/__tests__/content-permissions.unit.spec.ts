import type { MiddlewareRoute } from "@medusajs/framework/http"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { readdirSync, readFileSync } from "node:fs"
import { join, sep } from "node:path"
import middlewares from "../../middlewares"
import { mayDoContent } from "../may-do"

// Medusa's roles and permissions are a licensed feature, so the API tests run
// without them. This compares what the routes ask Medusa to check, and runs the check.

const ROUTES = join(__dirname, "../../admin")
const routes = (middlewares as { routes: MiddlewareRoute[] }).routes

type Policy = { resource: string; operation: string }
const policiesOf = (middleware: unknown) =>
  (middleware as { policies?: Policy[] }).policies ?? []

/** Each admin route in the folder, as "GET /admin/content/entries/:id". */
const adminRoutes = readdirSync(ROUTES, { recursive: true, encoding: "utf8" })
  .filter((file) => /(^|[\\/])route\.ts$/.test(file))
  .flatMap((file) => {
    const path = file
      .split(sep)
      .slice(0, -1)
      .map((part) => part.replace(/^\[(.+)\]$/, ":$1"))
      .join("/")
    const text = readFileSync(join(ROUTES, file), "utf8")
    const methods = [
      ...text.matchAll(/export (?:async function|function|const) ([A-Z]+)\b/g),
    ]
    return methods.map(([, method]) => `${method} /admin/${path}`)
  })
  .sort()

const askedOf = (route: string) => {
  const [method, path] = route.split(" ")
  return routes
    .filter(
      ({ methods, matcher }) =>
        matcher === path && (methods as string[] | undefined)?.includes(method!)
    )
    .flatMap(({ middlewares = [] }) => middlewares)
}

describe("the permissions of the admin routes", () => {
  it("are asked for by every route, before anything else", () => {
    expect(
      Object.fromEntries(
        adminRoutes.map((route) => [
          route,
          askedOf(route)
            .flatMap(policiesOf)
            .map(({ resource, operation }) => `${resource}:${operation}`)
            .join(" "),
        ])
      )
    ).toEqual({
      "DELETE /admin/content/entries/:id": "storefront_content:delete",
      "DELETE /admin/content/entries/:id/schedule": "storefront_content:update",
      "DELETE /admin/content/form-messages/:id": "customer:delete",
      "DELETE /admin/content/images/:id": "file:delete",
      "DELETE /admin/content/placements/:id": "storefront_content:update",
      "DELETE /admin/content/redirects/:id": "storefront_content:delete",
      "GET /admin/content/categories/:id":
        "product_category:read storefront_content:read",
      "GET /admin/content/collections/:id":
        "product_collection:read storefront_content:read",
      "GET /admin/content/definitions": "storefront_content:read",
      "GET /admin/content/entries": "storefront_content:read",
      "GET /admin/content/entries/:id": "storefront_content:read",
      "GET /admin/content/entries/:id/versions": "storefront_content:read",
      "GET /admin/content/entries/:id/versions/:number":
        "storefront_content:read",
      "GET /admin/content/form-messages": "customer:read",
      "GET /admin/content/form-messages/:id": "customer:read",
      "GET /admin/content/images": "file:read",
      "GET /admin/content/images/:id": "file:read",
      "GET /admin/content/languages": "storefront_content:read",
      "GET /admin/content/links": "storefront_content:read",
      "GET /admin/content/placements": "storefront_content:read",
      "GET /admin/content/products": "product:read storefront_content:read",
      "GET /admin/content/redirects": "storefront_content:read",
      "GET /admin/content/redirects/:id": "storefront_content:read",
      "GET /admin/content/redirects/address": "storefront_content:read",
      "GET /admin/content/storefronts": "storefront_content:read",
      "GET /admin/content/version": "storefront_content:read",
      "POST /admin/content/entries": "storefront_content:create",
      "POST /admin/content/entries/:id": "storefront_content:update",
      "POST /admin/content/entries/:id/duplicate": "storefront_content:create",
      "POST /admin/content/entries/:id/end": "storefront_content:update",
      "POST /admin/content/entries/:id/preview-token": "storefront_content:read",
      "POST /admin/content/entries/:id/publish": "storefront_content:update",
      "POST /admin/content/entries/:id/schedule": "storefront_content:update",
      "POST /admin/content/entries/:id/unpublish": "storefront_content:update",
      "POST /admin/content/entries/:id/versions/:number/restore":
        "storefront_content:update",
      "POST /admin/content/form-messages/batch": "customer:delete",
      "POST /admin/content/images": "file:create",
      "POST /admin/content/images/:id": "file:update",
      "POST /admin/content/placements": "storefront_content:update",
      "POST /admin/content/redirects": "storefront_content:create",
      "POST /admin/content/redirects/:id": "storefront_content:update",
      "POST /admin/content/redirects/batch": "storefront_content:delete",
      "POST /admin/content/redirects/imports":
        "storefront_content:create storefront_content:update",
      "POST /admin/content/redirects/imports/:transaction_id/confirm":
        "storefront_content:create storefront_content:update",
    })
    for (const route of adminRoutes) {
      expect([route, policiesOf(askedOf(route)[0])]).not.toEqual([route, []])
    }
  })
})

describe("the permission on content", () => {
  const ask = async (permissions: string[]): Promise<string> => {
    const check = mayDoContent("update") as unknown as (
      req: object,
      res: object,
      next: () => void
    ) => Promise<void>
    let answer = "no answer"
    await check(
      {
        auth_context: { actor_id: "user_1" },
        rbac_context: { role_ids: ["role_1"], permissions },
      },
      {},
      () => (answer = "allowed")
    ).catch((error: Error) => (answer = error.message))
    return answer
  }
  const hasRoles = (isInstalled: boolean) =>
    jest.spyOn(MedusaModule, "isInstalled").mockReturnValue(isInstalled)
  afterEach(() => jest.restoreAllMocks())

  it("lets a role through that has it, by name or as one of all", async () => {
    hasRoles(true)

    for (const permission of [
      "storefront_content:update",
      "storefront_content:*",
      "*:*",
    ]) {
      expect(await ask([permission])).toBe("allowed")
    }
    expect(await ask(["storefront_content:read", "product:update"])).toBe(
      "Insufficient permissions. Required policies: storefront_content:update"
    )
  })

  it("is not asked for in a store without roles", async () => {
    hasRoles(false)

    expect(await ask([])).toBe("allowed")
  })
})
