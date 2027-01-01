/** What the admin's screens are told of the targets of links. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkProductsToSalesChannelWorkflow,
} from "@medusajs/medusa/core-flows"
import { GET } from "medusa-plugin-storefront-studio/api/admin/content/links/route"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    let webshop: string

    const products = () => getContainer().resolve(Modules.PRODUCT)
    const ask = async (...link: string[]): Promise<Row> =>
      await api
        .get("/admin/content/links", { ...admin, params: { link } })
        .catch(({ response }: Row) => response)
    const describe = async (...link: string[]): Promise<Row[]> => {
      const { status, data } = await ask(...link)
      expect(status).toBe(200)
      return data.links
    }
    const addPage = async (content: object, isLive = true): Promise<string> => {
      const { entry } = (
        await api.post(ENTRIES, { type: "page", ...content }, admin)
      ).data
      if (isLive) {
        const { revision } = entry.draft
        await api.post(`${ENTRIES}/${entry.id}/publish`, { revision }, admin)
      }
      return entry.id
    }
    const addProduct = async (
      title: string,
      status: ProductStatus = ProductStatus.PUBLISHED
    ): Promise<string> =>
      (
        await products().createProducts([
          { title, handle: title.toLowerCase(), status },
        ])
      )[0].id
    const addCategory = async (
      name: string,
      more: object = {}
    ): Promise<string> =>
      (
        await products().createProductCategories([
          {
            name,
            handle: name.toLowerCase(),
            is_active: true,
            is_internal: false,
            ...more,
          },
        ])
      )[0].id
    const translate = async (
      reference: string,
      reference_id: string,
      translations: object
    ) =>
      await getContainer()
        .resolve(Modules.TRANSLATION)
        .createTranslations({
          reference,
          reference_id,
          locale_code: DE,
          translations: translations as Record<string, unknown>,
        })

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } })
      webshop = channels[0].id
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
    afterEach(() => jest.restoreAllMocks())

    it("tells of a page as it is live, and of a draft as it is saved", async () => {
      const translations = {
        [DE]: {
          is_enabled: true,
          slug: "ueber-uns",
          title: { value: "Über uns" },
        },
      }
      const live = await addPage({
        title: "About",
        slug: "about",
        sales_channel_ids: [webshop],
        translations,
      })
      const { entry } = (await api.get(`${ENTRIES}/${live}`, admin)).data
      const { revision } = entry.draft
      await api.post(
        `${ENTRIES}/${live}`,
        { revision, title: "Not yet", slug: "not-yet" },
        admin
      )
      const draft = await addPage(
        { title: "Team", slug: "team", translations },
        false
      )
      const empty = await addPage({ title: "New" }, false)
      expect((await describe(`page:${empty}`))[0]).toMatchObject({
        name: "New",
        url: null,
        locales: { [DE]: { url: null } },
      })
      const plain = await addPage({ title: "Plain", slug: "plain" })
      const home = await addPage({ title: "Home", slug: "home" })
      await api.post(
        "/admin/content/placements",
        { role: "homepage", entry_id: home, sales_channel_id: null },
        admin
      )

      const german = {
        [DE]: { name: "Über uns", url: "/ueber-uns", is_enabled: true },
      }
      expect(
        await describe(...[live, draft, plain, home].map((id) => `page:${id}`))
      ).toEqual([
        {
          link: `page:${live}`,
          kind: "page",
          status: "available",
          name: "About",
          url: "/about",
          sales_channel_ids: [webshop],
          locales: german,
        },
        {
          link: `page:${draft}`,
          kind: "page",
          status: "not_live",
          name: "Team",
          url: "/team",
          sales_channel_ids: null,
          locales: german,
        },
        {
          link: `page:${plain}`,
          kind: "page",
          status: "available",
          name: "Plain",
          url: "/plain",
          sales_channel_ids: null,
          // A language of which the page says nothing.
          locales: { [DE]: { name: "Plain", url: "/plain", is_enabled: true } },
        },
        {
          link: `page:${home}`,
          kind: "page",
          status: "available",
          name: "Home",
          url: "/",
          sales_channel_ids: null,
          locales: { [DE]: { name: "Home", url: "/", is_enabled: true } },
        },
      ])
    })

    it("tells why a visitor cannot reach what Medusa has", async () => {
      const shirt = await addProduct("Shirt")
      await linkProductsToSalesChannelWorkflow(getContainer()).run({
        input: { id: webshop, add: [shirt] },
      })
      await translate("product", shirt, { title: "Hemd" })
      const draft = await addProduct("Draft", ProductStatus.DRAFT)
      const alone = await addProduct("Alone")
      const [{ id: summer }] = await products().createProductCollections([
        { title: "Summer", handle: "summer" },
      ])
      const linen = await addCategory("Linen")
      await translate("product_category", linen, { name: "Leinen" })
      const off = await addCategory("Off", { is_active: false })
      const internal = await addCategory("Internal", { is_internal: true })
      const below = await addCategory("Below", { parent_category_id: off })

      const links = [
        `product:${shirt}`,
        `product:${draft}`,
        `product:${alone}`,
        `collection:${summer}`,
        ...[linen, off, internal, below].map((id) => `category:${id}`),
        "category:pcat_gone",
        "page:sfentry_gone",
      ]
      const described = await describe(...links)
      expect(described.map(({ link }) => link)).toEqual(links)
      expect(
        described.map(({ status, name, url, sales_channel_ids, locales }) => [
          status,
          name,
          url,
          sales_channel_ids,
          locales[DE]?.name,
        ])
      ).toEqual([
        ["available", "Shirt", "/products/shirt", [webshop], "Hemd"],
        ["not_published", "Draft", "/products/draft", [], "Draft"],
        ["no_channel", "Alone", "/products/alone", [], "Alone"],
        ["available", "Summer", "/collections/summer", null, "Summer"],
        ["available", "Linen", "/categories/linen", null, "Leinen"],
        ["inactive", "Off", "/categories/off", null, "Off"],
        ["inactive", "Internal", "/categories/internal", null, "Internal"],
        ["inactive_above", "Below", "/categories/below", null, "Below"],
        ["unknown", null, null, null, undefined],
        ["unknown", null, null, null, undefined],
      ])
    })

    it("tells nothing of Medusa's to a role that may not read it", async () => {
      const shirt = await addProduct("Shirt")
      await linkProductsToSalesChannelWorkflow(getContainer()).run({
        input: { id: webshop, add: [shirt] },
      })
      const alone = await addProduct("Alone")
      const page = await addPage({ title: "About", slug: "about" })
      const link = [
        `page:${page}`,
        `product:${shirt}`,
        `product:${alone}`,
        "product:prod_gone",
        "collection:pcol_1",
        "category:pcat_1",
      ]
      const isInstalled = MedusaModule.isInstalled.bind(MedusaModule)
      jest
        .spyOn(MedusaModule, "isInstalled")
        .mockImplementation(
          (...args) => args[0] === Modules.RBAC || isInstalled(...args)
        )
      const answerFor = async (...permissions: string[]): Promise<Row[]> => {
        let answer: Row = {}
        await GET(
          {
            scope: getContainer(),
            validatedQuery: { link },
            rbac_context: { permissions },
          } as any,
          { json: (body: Row) => (answer = body) } as any
        )
        return answer.links
      }

      const [ofPage, ...ofMedusa] = await answerFor()
      expect([ofPage.status, ofPage.name]).toEqual(["available", "About"])
      expect(ofMedusa).toEqual(
        // Not whether they exist either.
        link.slice(1).map((link) => ({
          link,
          kind: link.split(":")[0],
          status: "not_allowed",
          name: null,
          url: null,
          sales_channel_ids: null,
          locales: {},
        }))
      )

      const [, ofShirt, ofAlone] = await answerFor("product:read")
      expect(ofShirt).toMatchObject({
        name: "Shirt",
        status: "available",
        sales_channel_ids: null,
      })
      // Each kind has a permission of its own, as on Medusa's routes.
      const mayKnow = async (permission: string) =>
        (await answerFor(permission)).flatMap(({ kind, status }) =>
          status === "not_allowed" ? [] : [kind]
        )
      expect(await mayKnow("product:read")).toEqual([
        "page",
        "product",
        "product",
        "product",
      ])
      for (const kind of ["collection", "category"]) {
        expect(await mayKnow(`product_${kind}:read`)).toEqual(["page", kind])
      }
      // That it is in no channel is about channels too.
      expect(ofAlone).toMatchObject({
        status: "available",
        sales_channel_ids: null,
      })
      expect(
        (await answerFor("product:read", "sales_channel:read"))[1]
      ).toMatchObject({ sales_channel_ids: [webshop] })
    })

    it("refuses what names no target, too many, and anyone without a login", async () => {
      for (const link of [
        ["/about"],
        ["post:1"],
        ["page:"],
        Array.from({ length: 101 }, (_, n) => `page:${n}`),
        [],
      ]) {
        expect((await ask(...link)).status).toBe(400)
      }
      expect(await describe("page:1", "page:1")).toHaveLength(1)
      admin = { headers: {} }
      expect((await ask("page:1")).status).toBe(401)
    })
  },
})
