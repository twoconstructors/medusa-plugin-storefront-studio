import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  dynamicImport,
  isFileSkipped,
  Modules,
} from "@medusajs/framework/utils"
import { createRbacPoliciesWorkflow } from "@medusajs/medusa/core-flows"
import { join } from "node:path"
import createContentPolicies from "../storefront-studio-content-policies"

// Medusa's roles need a licence key to start, so this has a stand-in for their module.

jest.mock("@medusajs/medusa/core-flows", () => ({
  createRbacPoliciesWorkflow: jest.fn(),
}))

const KEYS = ["read", "create", "update", "delete"].map(
  (operation) => `storefront_content:${operation}`
)

/** The keys that the script creates, where the store has those of `known`. */
async function createdBeside(known: string[]): Promise<string[]> {
  const run = jest.fn()
  jest.mocked(createRbacPoliciesWorkflow).mockReturnValue({ run } as never)
  const container = {
    resolve: (name: string) => {
      expect(name).toBe(Modules.RBAC)
      return {
        listRbacPolicies: async ({ key }: { key: string[] }) =>
          known.filter((one) => key.includes(one)).map((key) => ({ key })),
      }
    },
  }
  await createContentPolicies({ container: container as never })
  return run.mock.calls.flatMap(([{ input }]) =>
    input.policies.map(({ key }: { key: string }) => key)
  )
}

afterEach(() => jest.restoreAllMocks())

describe("the script that creates the permissions on content", () => {
  it("creates one for each operation", async () => {
    expect((await createdBeside(["product:read"])).sort()).toEqual(
      [...KEYS].sort()
    )
  })

  it("leaves out those that are there", async () => {
    expect(await createdBeside(KEYS.slice(1))).toEqual(KEYS.slice(0, 1))
    expect(await createdBeside(KEYS)).toEqual([])
  })

  it.each([
    [true, false],
    [false, true],
  ])(
    "with roles %s, is passed over by `db:migrate`: %s",
    async (isInstalled, isSkipped) => {
      jest.spyOn(MedusaModule, "isInstalled").mockReturnValue(isInstalled)

      const script = await dynamicImport(
        join(__dirname, "../storefront-studio-content-policies.ts")
      )

      expect(isFileSkipped(script)).toBe(isSkipped)
    }
  )
})
