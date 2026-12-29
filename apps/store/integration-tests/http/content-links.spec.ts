/** Links that name a page, a product, a collection or a category. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkProductsToSalesChannelWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    let storefront: { headers: Record<string, string> }
    let webshop: string
    let outlet: string

    const products = () => getContainer().resolve(Modules.PRODUCT)
    const post = async (path: string, body: object = {}): Promise<Row> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }: Row) => response)
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data
    }
    const remove = async (id: string) =>
      expect((await api.delete(`${ENTRIES}/${id}`, admin)).status).toBe(200)

    /** Saves the draft as it is now with these keys changed. */
    const save = async (id: string, more: object): Promise<Row> => {
      const { draft } = (await api.get(`${ENTRIES}/${id}`, admin)).data.entry
      const { revision, title, slug, fields, blocks, translations } = draft
      return await change(`/${id}`, {
        revision,
        title,
        slug,
        sales_channel_ids: draft.sales_channel_ids,
        fields,
        blocks,
        translations,
        ...more,
      })
    }
    const tryPublish = async (id: string): Promise<Row> => {
      const { entry } = (await api.get(`${ENTRIES}/${id}`, admin)).data
      return await post(`/${id}/publish`, { revision: entry.draft.revision })
    }
    const publish = async (id: string) =>
      expect((await tryPublish(id)).status).toBe(200)
    const addPage = async (
      slug: string,
      more: object = {},
      isLive = true
    ): Promise<string> => {
      const { entry } = await change("", { type: "page" })
      await save(entry.id, { title: `The ${slug}`, slug, ...more })
      if (isLive) {
        await publish(entry.id)
      }
      return entry.id
    }
    const button = (link: string, german?: string) => ({
      type: "call_to_action",
      fields: { heading: "Look", button_label: "Go", button_link: link },
      ...(german !== undefined && {
        translations: { [DE]: { button_link: { value: german } } },
      }),
    })
    /** A live page with a button for each link. */
    const addButtons = async (...links: (string | [string, string])[]) =>
      await addPage("buttons", {
        blocks: links.map((link) => button(...([link].flat() as [string]))),
      })
    const read = async (path: string, locale?: string): Promise<Row> =>
      (
        await api.get(`/store/content/${path}`, {
          ...storefront,
          params: locale && { locale },
        })
      ).data.entry
    /** Where the buttons lead. `null` for one that leads nowhere. */
    const urls = async (locale?: string): Promise<(string | null)[]> =>
      (await read("entries/page/buttons", locale)).blocks.map(
        ({ fields }: Row) => fields.button_link && fields.button_link.url
      )
    const setHomepage = async (id: string) =>
      expect(
        (
          await api.post(
            "/admin/content/placements",
            { role: "homepage", entry_id: id, sales_channel_id: null },
            admin
          )
        ).status
      ).toBe(200)

    const addProduct = async (
      handle: string,
      status: ProductStatus = ProductStatus.PUBLISHED,
      channelId = webshop
    ): Promise<string> => {
      const [{ id }] = await products().createProducts([
        { title: handle, handle, status },
      ])
      await linkProductsToSalesChannelWorkflow(getContainer()).run({
        input: { id: channelId, add: [id] },
      })
      return id
    }
    const addCategory = async (
      handle: string,
      more: object = {}
    ): Promise<string> => {
      const [{ id }] = await products().createProductCategories([
        { name: handle, handle, is_active: true, is_internal: false, ...more },
      ])
      return id
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      webshop = channels[0].id
      outlet = channels[1].id
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [webshop] },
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

    it("lead to each kind of target, and never name its id", async () => {
      const page = await addPage("about")
      const product = await addProduct("shirt")
      const [{ id: collection }] = await products().createProductCollections([
        { title: "Summer", handle: "summer" },
      ])
      const category = await addCategory("linen")
      await addButtons(
        `page:${page}`,
        `product:${product}`,
        `collection:${collection}`,
        `category:${category}`,
        "/typed"
      )
      expect(await urls()).toEqual([
        "/about",
        "/products/shirt",
        "/collections/summer",
        "/categories/linen",
        "/typed",
      ])
      expect(
        JSON.stringify(await read("entries/page/buttons"))
      ).not.toContain(product)
    })

    it("follow a page to its new address, in each language", async () => {
      const page = await addPage("about", {
        translations: {
          [DE]: { slug: "ueber-uns", is_enabled: true, fields: {} },
        },
      })
      await addButtons(`page:${page}`)
      expect([await urls(), await urls(DE)]).toEqual([
        ["/about"],
        ["/ueber-uns"],
      ])
      await save(page, { slug: "about-us" })
      // A draft is no address yet.
      expect(await urls()).toEqual(["/about"])
      await publish(page)
      expect([await urls(), await urls(DE)]).toEqual([
        ["/about-us"],
        ["/ueber-uns"],
      ])
    })

    it("lead to the storefront's own address for the homepage", async () => {
      const page = await addPage("home", {
        translations: { [DE]: { slug: "", is_enabled: false, fields: {} } },
      })
      await addButtons(`page:${page}`)
      expect([await urls(), await urls(DE)]).toEqual([["/home"], [null]])
      await setHomepage(page)
      // Without a language of its own, it is there in the original.
      expect([await urls(), await urls(DE)]).toEqual([["/"], ["/"]])
    })

    it("lead to the language that was asked for, also on an original", async () => {
      const page = await addPage("about", {
        translations: {
          [DE]: { slug: "ueber-uns", is_enabled: true, fields: {} },
        },
      })
      const home = await addPage("home", {
        blocks: [button(`page:${page}`)],
        translations: { [DE]: { slug: "", is_enabled: false, fields: {} } },
      })
      await setHomepage(home)
      const { locale, blocks } = await read("home", DE)
      expect([locale, blocks[0].fields.button_link]).toEqual([
        null,
        { url: "/ueber-uns" },
      ])
    })

    it("lead nowhere while a visitor cannot see the target", async () => {
      const top = await addCategory("top")
      const internal = await addCategory("internal", { is_internal: true })
      const middle = await addCategory("middle", { parent_category_id: top })
      const targets = [
        `page:${await addPage("draft", {}, false)}`,
        `page:${await addPage("outlet", { sales_channel_ids: [outlet] })}`,
        `product:${await addProduct("draft", ProductStatus.DRAFT)}`,
        `product:${await addProduct("outlet", undefined, outlet)}`,
        `category:${internal}`,
        `category:${await addCategory("off", { is_active: false })}`,
        `category:${await addCategory("below", { parent_category_id: internal })}`,
        `category:${await addCategory("deep", { parent_category_id: middle })}`,
      ]
      // They all exist, so they stop no publish.
      await addButtons(...targets)
      expect(await urls()).toEqual([
        ...Array(7).fill(null),
        "/categories/deep",
      ])
      await products().updateProductCategories(top, { is_active: false })
      expect((await urls()).at(-1)).toBeNull()
    })

    it("can be others in a language, or else are the original's", async () => {
      const page = await addPage("about")
      const german = await addPage("deutsch")
      const hidden = await addPage("hidden", {}, false)
      await addButtons(
        [`page:${page}`, `page:${german}`],
        [`page:${page}`, `page:${hidden}`],
        [`page:${hidden}`, "/typed"]
      )
      expect(await urls()).toEqual(["/about", "/about", null])
      expect(await urls(DE)).toEqual(["/deutsch", "/about", "/typed"])
    })

    it("work in the items of the settings, and in a preview", async () => {
      const page = await addPage("about")
      const { entry } = await change("", { type: "settings" })
      const items = [
        { fields: { network: "other", link: `page:${page}` } },
      ]
      await save(entry.id, {
        fields: { ...entry.draft.fields, site_name: "Shop", social_links: items },
      })
      await publish(entry.id)
      expect((await read("settings")).fields.social_links[0].fields.link).toEqual(
        { url: "/about" }
      )

      const buttons = await addPage(
        "preview",
        { blocks: [button(`page:${page}`)] },
        false
      )
      const { token } = await change(`/${buttons}/preview-token`)
      const { data } = await api.get(`/store/content/preview/${buttons}`, {
        headers: {
          ...storefront.headers,
          "x-storefront-studio-preview-token": token,
        },
      })
      expect(data.entry.blocks[0].fields.button_link).toEqual({ url: "/about" })
    })

    it("warn on a save and are refused on a publish when the target is gone", async () => {
      const page = await addPage("about")
      const product = await addProduct("shirt")
      const settings = (await change("", { type: "settings" })).entry.id
      const id = await addPage(
        "buttons",
        {
          blocks: [
            button(`page:${page}`),
            button(`product:${product}`),
            button("collection:pcol_gone"),
            button("category:pcat_gone"),
            // An entry of another type is no page.
            button("/typed", `page:${settings}`),
          ],
        },
        false
      )
      await remove(page)
      await products().deleteProducts([product])
      const { data: before } = await api.get(`${ENTRIES}/${id}`, admin)
      const paths = before.entry.draft.blocks.map(
        ({ id }: Row) => `blocks.${id}`
      )
      const expected = [
        [`${paths[0]}.fields.button_link`, "unknown_page"],
        [`${paths[1]}.fields.button_link`, "unknown_product"],
        [`${paths[2]}.fields.button_link`, "unknown_collection"],
        [`${paths[3]}.fields.button_link`, "unknown_category"],
        [`${paths[4]}.translations.${DE}.button_link`, "unknown_page"],
      ]
      const listed = (errors: Row[]) =>
        errors.map(({ path, code }) => [path, code])
      expect(listed((await save(id, { title: "Buttons" })).warnings)).toEqual(
        expected
      )
      const { status, data } = await tryPublish(id)
      expect({ status, errors: listed(data.errors) }).toEqual({
        status: 400,
        errors: expected,
      })
    })

    it("are refused in a rich text", async () => {
      const { entry } = await change("", { type: "page" })
      const document = {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "About",
                marks: [{ type: "link", attrs: { href: "page:sfentry_1" } }],
              },
            ],
          },
        ],
      }
      const { status, data } = await post(`/${entry.id}`, {
        revision: entry.draft.revision,
        blocks: [
          { type: "rich_text", fields: { content: JSON.stringify(document) } },
        ],
      })
      expect({ status, code: data.errors?.[0].code }).toEqual({
        status: 400,
        code: "invalid_rich_text",
      })
    })

    it("stand in for the label of a menu's item", async () => {
      const page = await addPage("about")
      const { entry } = await change("", {
        type: "menu",
        role: "header",
        title: "Main",
      })
      await save(entry.id, {
        fields: {
          items: [
            { fields: { label: "", link: `page:${page}`, depth: 0 } },
            { fields: { label: "", link: "/typed", depth: 0 } },
          ],
        },
      })
      const { data } = await tryPublish(entry.id)
      const draft = (await api.get(`${ENTRIES}/${entry.id}`, admin)).data.entry
        .draft
      expect(data.errors).toEqual([
        expect.objectContaining({
          path: `fields.items.${draft.fields.items[1].id}.fields.label`,
          code: "required",
        }),
      ])
    })
  },
})
