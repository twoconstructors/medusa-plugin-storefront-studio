import { findHidden } from "../hidden-addresses"

const PATHS = {
  page: "/:slug",
  post: "/blog/:slug",
  post_category: "/blog/categories/:slug",
  product: "/products/:handle",
  collection: "/c.1/:handle/",
  category: "/categories/:handle",
}

const hidden = (slug: string, paths: object = {}, productPath = "/shop/p-:handle") =>
  findHidden(
    "page",
    { slug, sales_channel_ids: null, translations: {} },
    { ...PATHS, ...paths },
    [{ product_path: productPath, sales_channel_ids: null }]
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

  it("knows the blog and the types of a store, whose addresses can have slashes", () => {
    const paths = { ...PATHS, shop: "/shops/:slug" }
    const isHidden = (type: string, slug: string) =>
      findHidden(
        type,
        { slug, sales_channel_ids: null, translations: {} },
        paths,
        []
      ).length > 0
    expect(isHidden("page", "blog/linen")).toBe(true)
    expect(isHidden("page", "blog/2027/linen")).toBe(true)
    expect(isHidden("page", "shops/riga")).toBe(true)
    expect(isHidden("post", "categories/news")).toBe(true)
    expect(isHidden("post", "categories/news/old")).toBe(true)

    expect(isHidden("page", "blog")).toBe(false)
    expect(isHidden("post", "categories")).toBe(false)
    expect(isHidden("post", "2027/linen")).toBe(false)
    expect(isHidden("post_category", "news/old")).toBe(false)
    expect(isHidden("shop", "latvia/riga")).toBe(false)
  })

  it("names each language", () => {
    const translations = {
      "de-DE": { slug: "products/tuch" },
      "fr-FR": { slug: "" },
    }
    const errors = findHidden(
      "page",
      {
        slug: "towel",
        sales_channel_ids: null,
        translations: translations as never,
      },
      PATHS,
      []
    )
    expect(errors).toMatchObject([
      { path: "translations.de-DE.slug", code: "hidden_address" },
    ])
    expect(
      findHidden(
        "product",
        { slug: "", sales_channel_ids: null, translations: {} },
        PATHS,
        []
      )
    ).toEqual([])
  })

  it("leaves out a storefront that does not show the page", () => {
    const warnings = (page: string[] | null, storefront: string[] | null) =>
      findHidden(
        "page",
        { slug: "p/towel", sales_channel_ids: page, translations: {} },
        PATHS,
        [{ product_path: "/p/:handle", sales_channel_ids: storefront }]
      ).length
    expect(warnings(["a"], ["b"])).toBe(0)
    expect(warnings(["a"], ["b", "a"])).toBe(1)
    expect(warnings(null, ["b"])).toBe(1)
    expect(warnings(["a"], null)).toBe(1)
  })
})
