import { Modules } from "@medusajs/framework/utils"
import { STOREFRONT_STUDIO_MODULE } from "../../../modules/storefront-studio"
import { targetsOf } from "../link-targets"

const DE = "de-DE"
const product = {
  id: "prod_1",
  title: "Shirt",
  handle: "a b",
  status: "published",
  sales_channels_link: [{ sales_channel_id: "sc_1" }],
}
const services: Record<string, object> = {
  [STOREFRONT_STUDIO_MODULE]: {
    getPaths: async () => ({
      page: "/pages/:slug",
      product: "/p/:handle/:handle.html",
      collection: "/c/:handle",
      category: "/k/:handle",
    }),
    listReachableEntries: async () => [
      {
        id: "sfentry_1",
        type: "page",
        title: "About",
        slug: "about",
        is_homepage: false,
        locale: null,
      },
      {
        id: "sfentry_2",
        type: "page",
        title: "Home",
        slug: "home",
        is_homepage: true,
        locale: null,
      },
    ],
  },
  query: { graph: async () => ({ data: [product] }) },
  [Modules.PRODUCT]: {
    listProductCollections: async () => [
      { id: "pcol_1", title: "Summer", handle: "summer" },
    ],
    listProductCategories: async () => [
      {
        id: "pcat_1",
        name: "Linen",
        handle: "linen",
        mpath: "pcat_1",
        is_active: true,
        is_internal: false,
      },
    ],
  },
}
const scope = { resolve: (name: string) => services[name] } as any

it("puts each target where the store's option has its kind", async () => {
  const links = [
    "page:sfentry_1",
    "page:sfentry_2",
    "product:prod_1",
    "collection:pcol_1",
    "category:pcat_1",
  ]
  const targets = await targetsOf(
    scope,
    [...links, "/typed"],
    ["sc_1"],
    null,
    null
  )
  expect(links.map((link) => targets.get(link))).toEqual([
    { url: "/pages/about", name: "About", slug: "about" },
    { url: "/", name: "Home", slug: "home" },
    { url: "/p/a%20b/a%20b.html", name: "Shirt" },
    { url: "/c/summer", name: "Summer" },
    { url: "/k/linen", name: "Linen" },
  ])
  expect(targets.size).toBe(links.length)
})

it("asks for nothing without a target", async () => {
  expect(await targetsOf({} as any, ["/typed"], ["sc_1"], DE, DE)).toEqual(
    new Map()
  )
})
