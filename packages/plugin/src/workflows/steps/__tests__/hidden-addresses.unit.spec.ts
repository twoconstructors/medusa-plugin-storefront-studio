import { findHidden } from "../hidden-addresses"

const PATHS = {
  page: "/:slug",
  product: "/products/:handle",
  collection: "/c.1/:handle/",
  category: "/categories/:handle",
}

const hidden = (slug: string, paths: object = {}, productPath = "/shop/p-:handle") =>
  findHidden(
    "page",
    { slug, translations: {} },
    { ...PATHS, ...paths },
    [{ product_path: productPath }]
  ).length > 0

describe("findHidden", () => {
  it.each([
    "products/towel",
    "categories/linen",
    // Where one storefront has its products.
    "shop/p-towel",
  ])("warns of %j", (slug) => {
    expect(hidden(slug)).toBe(true)
  })

  it.each([
    "",
    "products",
    "products/towel/care",
    "about/products/towel",
    "shop/towel",
    "about/team",
  ])("accepts %j", (slug) => {
    expect(hidden(slug)).toBe(false)
  })

  it("goes by where the pages are", () => {
    const paths = { page: "/info/:slug", product: "/info/products/:handle" }
    expect(hidden("products/towel", paths)).toBe(true)
    expect(hidden("categories/linen", paths)).toBe(false)
  })

  it("takes a path for what it says", () => {
    expect(hidden("c-1/linen")).toBe(false)
    expect(hidden("linen", { collection: "/:handle" }, "/:handle/")).toBe(false)
  })

  it("names each language", () => {
    const translations = {
      "de-DE": { slug: "products/tuch" },
      "fr-FR": { slug: "" },
    }
    const errors = findHidden(
      "page",
      { slug: "towel", translations: translations as never },
      PATHS,
      []
    )
    expect(errors).toMatchObject([
      { path: "translations.de-DE.slug", code: "hidden_address" },
    ])
    expect(findHidden("product", { slug: "", translations: {} }, PATHS, [])).toEqual([])
  })
})
