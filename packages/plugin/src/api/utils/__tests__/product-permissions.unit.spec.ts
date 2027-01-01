import { getActorPermissions } from "@medusajs/framework/http"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { adminEntriesMiddlewares } from "../../admin/content/entries/middlewares"
import { adminLinksMiddlewares } from "../../admin/content/links/middlewares"
import { adminProductsMiddlewares } from "../../admin/content/products/middlewares"
import { adminRecordsMiddlewares } from "../../admin/content/records/middlewares"
import { mayRead } from "../may-read"

// Medusa's roles and permissions are a licensed feature, so the API tests run
// without them. This runs what a route asks Medusa to check.

jest.mock("@medusajs/framework/http", () => ({
  ...jest.requireActual("@medusajs/framework/http"),
  getActorPermissions: jest.fn(),
}))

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

describe("the permission of one collection or category with its content", () => {
  it.each([
    ["/admin/content/collections/:id", "product_collection:read"],
    ["/admin/content/categories/:id", "product_category:read"],
  ])("is Medusa's own for %s", async (matcher, permission) => {
    hasRoles(true)
    const [check] =
      adminRecordsMiddlewares.find((route) => route.matcher === matcher)
        ?.middlewares ?? []

    expect(await answerOf(check, [permission])).toBe("allowed")
    expect(await answerOf(check, ["product:read"])).toBe(
      `Insufficient permissions. Required policies: ${permission}`
    )
  })
})

describe("the permission of creating an entry", () => {
  const route = adminEntriesMiddlewares.find(
    ({ method, matcher }) =>
      matcher === "/admin/content/entries" && method?.includes("POST")
  )
  /** The first refusal of the checks that come after that of the body. */
  const ask = async (type: string, permissions: string[]) => {
    for (const check of route?.middlewares?.slice(1) ?? []) {
      const answer = await answerOf(check, permissions, { type })
      if (answer !== "allowed") {
        return answer
      }
    }
    return "allowed"
  }

  it("is Medusa's own on products, for a description", async () => {
    hasRoles(true)

    expect(await ask("product", ["product:read"])).toBe("allowed")
    expect(await ask("product", ["file:read", "product:create"])).toBe(
      "Insufficient permissions. Required policies: product:read"
    )
  })

  it("is the one on collections or on categories, for theirs", async () => {
    hasRoles(true)

    for (const type of ["collection", "category"]) {
      expect(await ask(type, [`product_${type}:read`])).toBe("allowed")
      expect(await ask(type, ["product:read"])).toBe(
        `Insufficient permissions. Required policies: product_${type}:read`
      )
    }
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

describe("the permissions of the route for links", () => {
  /** What `mayRead` says after the route's middleware. */
  const ask = async (): Promise<boolean> => {
    const [load] = adminLinksMiddlewares[0].middlewares ?? []
    const req: any = { auth_context: { actor_id: "user_1" }, scope: {} }
    let isAsked = false
    await (load as Function)(req, {}, () => (isAsked = true))
    expect(isAsked).toBe(true)
    return mayRead(req, "product")
  }

  it("are those of the user, and refuse nobody", async () => {
    hasRoles(true)
    jest.mocked(getActorPermissions).mockResolvedValueOnce(new Set(["product:read"]))
    expect(await ask()).toBe(true)
    jest.mocked(getActorPermissions).mockResolvedValueOnce(new Set(["file:read"]))
    expect(await ask()).toBe(false)
  })

  it("are not asked for in a store without roles", async () => {
    hasRoles(false)
    expect(await ask()).toBe(true)
  })
})
