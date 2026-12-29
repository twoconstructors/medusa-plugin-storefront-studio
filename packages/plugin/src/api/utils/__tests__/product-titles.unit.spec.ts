import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { withEntryTitles, withProductTitles } from "../product-titles"

// Medusa's roles and permissions are a licensed feature, so the API tests run
// without them. `permissions` are what Medusa's check leaves on the request.
describe("the title of an entry that describes a product", () => {
  const entry = {
    id: "sfentry_1",
    type: "product",
    product_id: "prod_1",
    title: "",
    placements: [],
  }
  const page = {
    id: "sfentry_2",
    type: "page",
    product_id: null,
    title: "About",
    placements: [],
  }
  const listProducts = jest.fn(async () => [{ id: "prod_1", title: "Shirt" }])
  const logError = jest.fn()
  const request = (permissions?: string[]) =>
    ({
      scope: { resolve: () => ({ listProducts, error: logError }) },
      rbac_context: permissions && { permissions },
    }) as unknown as Parameters<typeof withProductTitles>[0]

  const hasRoles = (isInstalled: boolean) =>
    jest.spyOn(MedusaModule, "isInstalled").mockReturnValue(isInstalled)

  afterEach(() => {
    jest.restoreAllMocks()
    listProducts.mockClear()
  })

  it("is the product's, sorted among the others", async () => {
    hasRoles(false)

    expect(await withProductTitles(request(), [entry, page])).toEqual([
      page,
      { ...entry, title: "Shirt" },
    ])
  })

  it("is only for a role that may read products", async () => {
    hasRoles(true)
    const entries = [entry, page]

    for (const allowed of ["product:read", "product:*", "*:*"]) {
      expect(
        await withProductTitles(request(["file:read", allowed]), entries)
      ).toEqual([page, { ...entry, title: "Shirt" }])
    }
    listProducts.mockClear()
    for (const permissions of [undefined, [], ["file:read"]]) {
      expect(await withProductTitles(request(permissions), entries)).toEqual(
        entries
      )
    }
    expect(listProducts).not.toHaveBeenCalled()
  })

  it("is left out, and logged, when the products cannot be read", async () => {
    hasRoles(false)
    listProducts.mockRejectedValueOnce(new Error("Medusa is down"))

    expect(await withProductTitles(request(), [entry, page])).toEqual([
      entry,
      page,
    ])
    expect(logError).toHaveBeenCalledTimes(1)
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining("Medusa is down")
    )
  })

  it("asks Medusa once for both lists, and not without a product", async () => {
    hasRoles(false)
    const earlier = { ...entry, id: "sfentry_3", count: 2 }

    expect(
      await withEntryTitles(request(), {
        used_in: [entry],
        earlier_versions: [earlier],
      })
    ).toEqual({
      used_in: [{ ...entry, title: "Shirt" }],
      earlier_versions: [{ ...earlier, title: "Shirt" }],
    })
    expect(listProducts).toHaveBeenCalledTimes(1)

    listProducts.mockClear()
    await withEntryTitles(request(), { used_in: [page], earlier_versions: [] })
    expect(listProducts).not.toHaveBeenCalled()
  })
})
