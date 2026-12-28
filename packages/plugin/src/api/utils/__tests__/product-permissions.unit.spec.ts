import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { adminEntriesMiddlewares } from "../../admin/content/entries/middlewares"

// Medusa's roles and permissions are a licensed feature, so the API tests run
// without them. This runs what the route asks Medusa to check.
describe("the permission of creating an entry", () => {
  const route = adminEntriesMiddlewares.find(
    ({ method, matcher }) =>
      matcher === "/admin/content/entries" && method?.includes("POST")
  )

  /** What the check says to a role with these permissions. */
  const ask = async (type: string, permissions: string[]): Promise<string> => {
    const check = route?.middlewares?.at(-1) as unknown as (
      req: object,
      res: object,
      next: () => void
    ) => Promise<void>
    let answer = "no answer"
    try {
      await check(
        {
          validatedBody: { type },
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
