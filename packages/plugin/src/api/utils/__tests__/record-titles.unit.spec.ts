import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { withEntryTitles, withRecordTitles } from "../record-titles"

// Medusa's roles and permissions are a licensed feature, so the API tests run
// without them. `permissions` are what Medusa's check leaves on the request.
describe("the title of an entry that describes a record", () => {
  const entry = {
    id: "sfentry_1",
    type: "product",
    product_id: "prod_1",
    collection_id: null,
    category_id: null,
    title: "",
    placements: [],
  }
  const page = {
    id: "sfentry_2",
    type: "page",
    product_id: null,
    collection_id: null,
    category_id: null,
    title: "About",
    placements: [],
  }
  const listProducts = jest.fn(async () => [{ id: "prod_1", title: "Shirt" }])
  const listProductCollections = jest.fn(async () => [
    { id: "pcol_1", title: "Summer" },
  ])
  const listProductCategories = jest.fn(async () => [
    { id: "pcat_1", name: "Caps" },
  ])
  const logError = jest.fn()
  const collection = {
    ...entry,
    id: "sfentry_4",
    type: "collection",
    product_id: null,
    collection_id: "pcol_1",
  }
  const category = {
    ...entry,
    id: "sfentry_5",
    type: "category",
    product_id: null,
    category_id: "pcat_1",
  }
  const request = (permissions?: string[]) =>
    ({
      scope: {
        resolve: () => ({
          listProducts,
          listProductCollections,
          listProductCategories,
          error: logError,
        }),
      },
      rbac_context: permissions && { permissions },
    }) as unknown as Parameters<typeof withRecordTitles>[0]

  const hasRoles = (isInstalled: boolean) =>
    jest.spyOn(MedusaModule, "isInstalled").mockReturnValue(isInstalled)

  afterEach(() => {
    jest.restoreAllMocks()
    listProducts.mockClear()
    logError.mockClear()
  })

  it("is the product's, sorted among the others", async () => {
    hasRoles(false)

    expect(await withRecordTitles(request(), [entry, page])).toEqual([
      page,
      { ...entry, title: "Shirt" },
    ])
  })

  it("is only for a role that may read products", async () => {
    hasRoles(true)
    const entries = [entry, page]

    for (const allowed of ["product:read", "product:*", "*:*"]) {
      expect(
        await withRecordTitles(request(["file:read", allowed]), entries)
      ).toEqual([page, { ...entry, title: "Shirt" }])
    }
    listProducts.mockClear()
    for (const permissions of [undefined, [], ["file:read"]]) {
      expect(await withRecordTitles(request(permissions), entries)).toEqual(
        entries
      )
    }
    expect(listProducts).not.toHaveBeenCalled()
  })

  it("is left out, and logged, when the products cannot be read", async () => {
    hasRoles(false)
    listProducts.mockRejectedValueOnce(new Error("Medusa is down"))

    expect(await withRecordTitles(request(), [entry, page])).toEqual([
      entry,
      page,
    ])
    expect(logError).toHaveBeenCalledTimes(1)
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining("Medusa is down")
    )
  })

  it("is that of each kind, as far as the role may read it", async () => {
    hasRoles(true)
    const entries = [collection, entry, category]

    expect(
      await withRecordTitles(
        request([
          "product:read",
          "product_collection:read",
          "product_category:read",
        ]),
        entries
      )
    ).toMatchObject([
      { title: "Caps" },
      { title: "Shirt" },
      { title: "Summer" },
    ])
    expect(
      await withRecordTitles(request(["product_category:read"]), entries)
    ).toMatchObject([
      { id: collection.id, title: "" },
      { id: entry.id, title: "" },
      { id: category.id, title: "Caps" },
    ])
  })

  it("is there for one kind when another cannot be read", async () => {
    hasRoles(false)
    listProductCollections.mockRejectedValueOnce(new Error("Medusa is down"))

    expect(
      await withRecordTitles(request(), [category, collection])
    ).toMatchObject([
      { id: collection.id, title: "" },
      { id: category.id, title: "Caps" },
    ])
    expect(logError).toHaveBeenCalledTimes(1)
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
