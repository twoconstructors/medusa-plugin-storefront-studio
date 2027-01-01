/** Links to the entries of a store's own content type. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  fillRegistry,
  storeBlocksNow,
  storeTypesNow,
} from "medusa-plugin-storefront-studio/definitions/registry"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const TYPE = "shop_location"
const DE = "de-DE"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config
    let outlet: string

    const post = async (path: string, body: object = {}): Promise<Row> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    const add = async (body: object): Promise<Row> => {
      const { status, data } = await post("", body)
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data
    }
    const publish = async (id: string, revision = 1) => {
      const { status, data } = await post(`/${id}/publish`, { revision })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
    }
    const save = async (id: string, revision: number, body: object) => {
      const { status, data } = await post(`/${id}`, { revision, ...body })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
    }
    const riga = (more: object = {}) => ({
      title: "Riga",
      slug: "riga",
      fields: { address: "Brīvības iela 1" },
      translations: {
        [DE]: { slug: "riga-laden", title: { value: "Riga (Laden)" } },
      },
      ...more,
    })
    const addShop = async (more: object = {}) =>
      (await add({ type: TYPE, ...riga(more) })).entry.id as string
    /** A page with a button for each link, whose addresses it gives back. */
    const pageWith = async (...links: string[]) => {
      const { entry, warnings } = await add({
        type: "page",
        title: "About",
        slug: "about",
        translations: { [DE]: { slug: "ueber" } },
        blocks: links.map((button_link) => ({
          type: "hero",
          fields: { heading: "Visit", button_label: "Go", button_link },
        })),
      })
      return {
        id: entry.id as string,
        codes: warnings.map(({ code }: Row) => code),
      }
    }
    const urls = async (query = ""): Promise<(string | null)[]> => {
      const { data } = await api.get(
        `/store/content/entries/page/${query ? "ueber" : "about"}${query}`,
        storefront
      )
      return data.entry.blocks.map(
        ({ fields }: Row) => fields.button_link?.url ?? null
      )
    }
    const describe_ = async (...link: string[]): Promise<Row[]> =>
      (await api.get("/admin/content/links", { ...admin, params: { link } }))
        .data.links

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      outlet = channels[1].id
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channels[0].id] },
      })
      storefront = { headers: { "x-publishable-api-key": keys[0].token } }
      const anna = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: anna })
      await createUserAccountWorkflow(container).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: anna.email },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", anna)
      admin = { headers: { authorization: `Bearer ${data.token}` } }
      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: [{ locale_code: DE }],
      })
    })

    it("lead to the type's path, in each language, and follow the address", async () => {
      const shop = await addShop()
      const { id, codes } = await pageWith(`${TYPE}:${shop}`, `page:${shop}`)
      // A shop is no page.
      expect(codes).toEqual(["unknown_page"])
      const refused = await post(`/${id}/publish`, { revision: 1 })
      expect(refused.data.errors).toMatchObject([{ code: "unknown_page" }])

      await save(id, 1, {
        title: "About",
        slug: "about",
        translations: { [DE]: { slug: "ueber" } },
        blocks: [
          {
            type: "hero",
            fields: {
              heading: "Visit",
              button_label: "Go",
              button_link: `${TYPE}:${shop}`,
            },
          },
        ],
      })
      await publish(id, 2)
      // A link to a draft leads nowhere yet.
      expect(await urls()).toEqual([null])
      await publish(shop)
      expect(await urls()).toEqual(["/locations/riga"])
      expect(await urls(`?locale=${DE}`)).toEqual(["/locations/riga-laden"])

      await save(shop, 1, riga({ slug: "riga-centre" }))
      await publish(shop, 2)
      expect(await urls()).toEqual(["/locations/riga-centre"])

      await save(shop, 2, riga({ sales_channel_ids: [outlet] }))
      await publish(shop, 3)
      expect(await urls()).toEqual([null])
    })

    it("stand in a menu with the entry's name", async () => {
      const shop = await addShop()
      await publish(shop)
      const { entry } = await add({
        type: "menu",
        role: "footer",
      })
      await save(entry.id, 1, {
        title: "Footer",
        fields: {
          items: [{ fields: { label: "", link: `${TYPE}:${shop}`, depth: 0 } }],
        },
      })
      await publish(entry.id, 2)

      const itemsOf = async (query = "") =>
        (await api.get(`/store/content/menus/footer${query}`, storefront)).data
          .menu.items
      expect(await itemsOf()).toMatchObject([
        { label: "Riga", link: { url: "/locations/riga" } },
      ])
      expect(await itemsOf(`?locale=${DE}`)).toMatchObject([
        { label: "Riga (Laden)", link: { url: "/locations/riga-laden" } },
      ])
    })

    it("are refused when there is no such entry or type", async () => {
      const shop = await addShop()
      const { id, codes } = await pageWith(
        `${TYPE}:sfentry_gone`,
        `event:${shop}`,
        // It has no address.
        `settings:${shop}`
      )
      expect(codes).toEqual(Array(3).fill("unknown_entry"))
      const { data } = await post(`/${id}/publish`, { revision: 1 })
      expect(data.errors.map(({ code }: Row) => code)).toEqual(
        Array(3).fill("unknown_entry")
      )

      const wrong = await post("", {
        type: "page",
        blocks: [{ type: "hero", fields: { button_link: "event:prod_1" } }],
      })
      expect(wrong.data.errors).toMatchObject([{ code: "invalid_link" }])
    })

    it("are described for the admin", async () => {
      const shop = await addShop({ sales_channel_ids: [outlet] })
      const link = `${TYPE}:${shop}`
      const described = {
        link,
        kind: TYPE,
        name: "Riga",
        url: "/locations/riga",
        sales_channel_ids: [outlet],
        locales: {
          [DE]: {
            name: "Riga (Laden)",
            url: "/locations/riga-laden",
            is_enabled: true,
          },
        },
      }
      expect(await describe_(link)).toEqual([
        { ...described, status: "not_live" },
      ])
      await publish(shop)
      expect(
        await describe_(link, `page:${shop}`, `event:${shop}`)
      ).toMatchObject([
        { ...described, status: "available" },
        { kind: "page", status: "unknown", name: null },
        { kind: "event", status: "unknown", name: null },
      ])
    })

    it("lead nowhere while the type's definition is gone", async () => {
      const shop = await addShop()
      await publish(shop)
      const { id } = await pageWith(`${TYPE}:${shop}`)
      await publish(id)
      const types = [...storeTypesNow()]
      fillRegistry([...storeBlocksNow()])
      try {
        expect(await urls()).toEqual([null])
        expect(await describe_(`${TYPE}:${shop}`)).toMatchObject([
          { status: "unknown" },
        ])
      } finally {
        fillRegistry([...storeBlocksNow()], [], types)
      }
      expect(await urls()).toEqual(["/locations/riga"])
    })
  },
})
