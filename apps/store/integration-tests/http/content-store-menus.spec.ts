/** Menus as a storefront gets them. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  linkProductsToSalesChannelWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioDeleteEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const MENUS = "/store/content/menus"
const DE = "de-DE"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Row = Record<string, any>
    type Storefront = { headers: Record<string, string> }
    let webshop: string
    let outlet: string
    /** Its key has the webshop only. */
    let storefront: Storefront
    /** Its key has both. */
    let several: Storefront

    const products = () => getContainer().resolve(Modules.PRODUCT)
    const get = async (
      place: string,
      params: object = {},
      from = storefront
    ): Promise<Row> =>
      await api
        .get(`${MENUS}/${place}`, { ...from, params })
        .catch(({ response }: Row) => response)
    const visit = async (params: object = {}, from = storefront): Promise<Row> => {
      const { status, data } = await get("header", params, from)
      expect({ status, keys: Object.keys(data) }).toEqual({
        status: 200,
        keys: ["menu"],
      })
      return data.menu
    }
    /** The tree with a label, an address and what is below for each item. */
    const treeOf = ({ items }: Row): unknown[] => items.map(short)
    const short = ({ label, link, children }: Row): unknown[] => [
      label,
      link && link.url,
      ...children.map(short),
    ]

    const create = async (input: Row, content: object): Promise<string> => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({ input: { user_id: null, ...input } as any })
      await save(result.entry.id, 1, content)
      return result.entry.id
    }
    const save = async (id: string, revision: number, content: object) =>
      await storefrontStudioSaveDraftWorkflow(getContainer()).run({
        input: { id, revision, content, user_id: null },
      })
    const publish = async (id: string, revision = 2): Promise<string> => {
      await storefrontStudioPublishEntryWorkflow(getContainer()).run({
        input: { id, revision, user_id: null },
      })
      return id
    }
    const item = (depth: number, label: string, link = "", more: Row = {}) => ({
      fields: { label, link, depth },
      translations: Object.fromEntries(
        Object.entries(more).map(([locale, texts]) => [
          locale,
          Object.fromEntries(
            Object.entries(texts as Row).map(([name, value]) => [name, { value }])
          ),
        ])
      ),
    })
    const menu = async (
      items: object[],
      { channel = null as string | null, role = "header", ...content } = {}
    ): Promise<string> =>
      await create(
        { type: "menu", role, sales_channel_id: channel },
        { title: "Main", fields: { items }, ...content }
      )
    const liveMenu = async (...input: Parameters<typeof menu>) =>
      await publish(await menu(...input))
    const page = async (slug: string, more: object = {}): Promise<string> =>
      await publish(
        await create({ type: "page" }, { title: `The ${slug}`, slug, ...more })
      )
    const german = (slug: string, title = "", is_enabled = true) => ({
      translations: {
        [DE]: {
          slug,
          is_enabled,
          fields: {},
          ...(title && { title: { value: title } }),
        },
      },
    })
    const translate = async (
      reference: string,
      reference_id: string,
      translations: object
    ) =>
      await getContainer()
        .resolve(Modules.TRANSLATION)
        .createTranslations([
          { reference, reference_id, locale_code: DE, translations },
        ] as any)

    const createStorefront = async (...channelIds: string[]) => {
      const container = getContainer()
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: channelIds },
      })
      return { headers: { "x-publishable-api-key": keys[0].token } }
    }

    beforeEach(async () => {
      const { result } = await createSalesChannelsWorkflow(getContainer()).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      ;[webshop, outlet] = result.map(({ id }) => id)
      storefront = await createStorefront(webshop)
      several = await createStorefront(webshop, outlet)
      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: [{ locale_code: DE }],
      })
    })

    it("answers the usual 404 without a live menu for the place", async () => {
      await menu([item(0, "Draft", "/draft")])
      await liveMenu([item(0, "Below", "/below")], { role: "footer" })
      for (const place of ["header", "gone", "menu:footer", "%00", "a%2Fb"]) {
        const { status, data } = await get(place)
        expect({ place, status, type: data.type }).toEqual({
          place,
          status: 404,
          type: "not_found",
        })
      }
      expect((await get("footer")).status).toBe(200)
    })

    it("returns three levels in their order", async () => {
      const id = await liveMenu([
        item(0, "Shop"),
        item(1, "Shirts", "/shirts"),
        item(2, "Linen", "/linen"),
        item(2, "Wool", "/wool"),
        item(1, "Towels", "/towels"),
        item(0, "Empty heading"),
        item(0, "Contact", "mailto:hello@example.com"),
      ])
      const header = await visit()
      expect(header).toEqual({
        id,
        role: "header",
        locale: null,
        published_at: expect.any(String),
        items: expect.any(Array),
      })
      expect(header.items[0].children[0]).toEqual({
        id: expect.stringMatching(/^sfmenuitem_/),
        label: "Shirts",
        link: { url: "/shirts" },
        children: expect.any(Array),
      })
      expect(treeOf(header)).toEqual([
        [
          "Shop",
          null,
          ["Shirts", "/shirts", ["Linen", "/linen"], ["Wool", "/wool"]],
          ["Towels", "/towels"],
        ],
        ["Empty heading", null],
        ["Contact", "mailto:hello@example.com"],
      ])
    })

    it("names an item after what it leads to, in each language", async () => {
      const about = await page("about", german("ueber-uns", "Über uns"))
      const [{ id: shirt }] = await products().createProducts([
        { title: "Shirt", handle: "shirt", status: ProductStatus.PUBLISHED },
      ])
      await linkProductsToSalesChannelWorkflow(getContainer()).run({
        input: { id: webshop, add: [shirt] },
      })
      const [{ id: linen }] = await products().createProductCategories([
        { name: "Linen", handle: "linen", is_active: true },
      ])
      await translate("product", shirt, { title: "Hemd" })
      await translate("product_category", linen, { name: "Leinen" })
      await liveMenu([
        item(0, "", `page:${about}`),
        item(1, "", `product:${shirt}`),
        item(1, "Our linen", `category:${linen}`, { [DE]: { label: "Unser" } }),
        item(1, "", `category:${linen}`, { [DE]: { label: "Eigenes" } }),
      ])
      expect(treeOf(await visit())).toEqual([
        [
          "The about",
          "/about",
          ["Shirt", "/products/shirt"],
          ["Our linen", "/categories/linen"],
          ["Linen", "/categories/linen"],
        ],
      ])
      const { locale, ...menu } = await visit({ locale: DE })
      expect(locale).toBe(DE)
      expect(treeOf(menu)).toEqual([
        [
          "Über uns",
          "/ueber-uns",
          ["Hemd", "/products/shirt"],
          ["Unser", "/categories/linen"],
          ["Eigenes", "/categories/linen"],
        ],
      ])
    })

    it("leaves out what leads nowhere, with everything below it", async () => {
      const about = await page("about")
      await liveMenu([
        item(0, "Shop"),
        item(1, "Hidden", `page:${about}`),
        item(2, "Below", "/below"),
        item(1, "Beside", "/beside"),
        item(2, "Under", "/under"),
        item(0, "", `page:${about}`),
        item(1, "Gone with it", "/gone"),
        item(0, "Last", "/last"),
      ])
      expect(treeOf(await visit())).toHaveLength(3)
      await storefrontStudioUnpublishEntryWorkflow(getContainer()).run({
        input: { id: about, user_id: null } as any,
      })
      expect(treeOf(await visit())).toEqual([
        ["Shop", null, ["Beside", "/beside", ["Under", "/under"]]],
        ["Last", "/last"],
      ])
    })

    it("has other links in a language, and other hidden ones", async () => {
      const about = await page("about", german("", "", false))
      const deutsch = await page("deutsch")
      await liveMenu([
        item(0, "Off there", `page:${about}`),
        item(0, "Own", `page:${about}`, { [DE]: { link: `page:${deutsch}` } }),
        item(0, "", `page:${about}`, { [DE]: { link: "/typed" } }),
      ])
      expect(treeOf(await visit())).toEqual([
        ["Off there", "/about"],
        ["Own", "/about"],
        ["The about", "/about"],
      ])
      // The last one has no name there, and nobody could read it.
      expect(treeOf(await visit({ locale: DE }))).toEqual([["Own", "/deutsch"]])
    })

    it("keeps the name of the original's target beside a typed link", async () => {
      const about = await page("about", german("ueber-uns", "Über uns"))
      await liveMenu([
        item(0, "", `page:${about}`, { [DE]: { link: "/typed" } }),
      ])
      expect(treeOf(await visit({ locale: DE }))).toEqual([
        ["Über uns", "/typed"],
      ])
    })

    it("is in the original where the menu is off, and leads to the language", async () => {
      const about = await page("about", german("ueber-uns", "Über uns"))
      await liveMenu(
        [
          item(0, "", `page:${about}`),
          item(0, "Shop", "/shop", { [DE]: { label: "Laden" } }),
        ],
        german("", "", false) as object
      )
      const header = await visit({ locale: DE })
      expect(header.locale).toBeNull()
      expect(treeOf(header)).toEqual([
        ["The about", "/ueber-uns"],
        ["Shop", "/shop"],
      ])
    })

    it("is the channel's own from its first publish until it is deleted", async () => {
      await liveMenu([item(0, "Default", "/default")])
      const own = await menu([item(0, "Own", "/own")], { channel: webshop })
      const labelIn = async (params: object = {}, from = storefront) =>
        (await visit(params, from)).items[0].label
      expect(await labelIn()).toBe("Default")
      await publish(own)
      expect(await labelIn()).toBe("Own")
      expect(await labelIn({}, several)).toBe("Default")
      expect(await labelIn({ sales_channel_id: webshop }, several)).toBe("Own")
      expect(await labelIn({ sales_channel_id: outlet }, several)).toBe(
        "Default"
      )
      await storefrontStudioDeleteEntryWorkflow(getContainer()).run({
        input: { id: own } as any,
      })
      expect(await labelIn()).toBe("Default")
    })
  },
})
