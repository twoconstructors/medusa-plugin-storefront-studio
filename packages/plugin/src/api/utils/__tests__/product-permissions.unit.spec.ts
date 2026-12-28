import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { adminEntriesMiddlewares } from "../../admin/content/entries/middlewares"
import { adminProductsMiddlewares } from "../../admin/content/products/middlewares"

// Medusa's roles and permissions are a licensed feature, so the API tests run
// without them. This runs what a route asks Medusa to check.

/** What a check of a route says to a role with these permissions. */
async function answerOf(
  middleware: unknown,
  permissions: string[],
  validatedBody?: object
): Promise<string> {
  const check = middleware as (
    req: object,
    res: object,
    next: () => void
  ) => Promise<void>
  let answer = "no answer"
  try {
    await check(
      {
        validatedBody,
        auth_context: { actor_id: "user_1" },
        rbac_context: { role_ids: ["role_1"], permissions },
      },
      {},
      () => (answer = "allowed")
    )
  } catch (error) {
    answer = (error as Error).message
  }
  return answer
}

const hasRoles = (isInstalled: boolean) =>
  jest.spyOn(MedusaModule, "isInstalled").mockReturnValue(isInstalled)

afterEach(() => {
  jest.restoreAllMocks()
})

describe("the permission of listing products", () => {
  const route = adminProductsMiddlewares.find(
    ({ method, matcher }) =>
      matcher === "/admin/content/products" && method?.includes("GET")
  )
  // Before anything about the request is said.
  const ask = async (permissions: string[]) =>
    await answerOf(route?.middlewares?.[0], permissions)

  it("is Medusa's own on products", async () => {
    hasRoles(true)

    expect(await ask(["product:read"])).toBe("allowed")
    expect(await ask(["file:read", "product:create"])).toBe(
      "Insufficient permissions. Required policies: product:read"
    )
  })

  it("is not asked for in a store without roles", async () => {
    hasRoles(false)

    expect(await ask([])).toBe("allowed")
  })
})

describe("the permission of creating an entry", () => {
  const route = adminEntriesMiddlewares.find(
    ({ method, matcher }) =>
      matcher === "/admin/content/entries" && method?.includes("POST")
  )
  const ask = async (type: string, permissions: string[]) =>
    await answerOf(route?.middlewares?.at(-1), permissions, { type })

  it("is Medusa's own on products, for a description", async () => {
    hasRoles(true)

    expect(await ask("product", ["product:read"])).toBe("allowed")
    expect(await ask("product", ["file:read", "product:create"])).toBe(
      "Insufficient permissions. Required policies: product:read"
    )
  })

  it("is not asked for with another type", async () => {
    hasRoles(true)

    expect(await ask("page", [])).toBe("allowed")
    // Refused later, with an answer of its own.
    expect(await ask("nope", [])).toBe("allowed")
  })

  it("is not asked for in a store without roles", async () => {
    hasRoles(false)

    expect(await ask("product", [])).toBe("allowed")
  })
})
