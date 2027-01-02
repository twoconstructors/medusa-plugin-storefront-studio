import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkProductsToSalesChannelWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioDeleteEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioSetPlacementWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const PAGES = "/store/content/entries/page"
const PREVIEW = "/store/content/preview"
const TOKEN_HEADER = "x-storefront-studio-preview-token"
const MINUTE = 60 * 1000

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Headers = Record<string, string>
    /** The ids of two sales channels. */
    let webshop: string
    let outlet: string
    /** Its key has the webshop only. */
    let storefront: Headers
    /** Anna's login. */
    let login: string

    const text = (value: string) => ({ value })
    const richText = (value: string) => ({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
    })
    const hero = (heading: string, block: object = {}) => ({
      type: "hero",
      fields: { heading },
      ...block,
    })
    const headings = ({ blocks }: Row) =>
      blocks.map(({ fields }: Row) => fields.heading)

    const create = async (content: object) => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({ input: { type: "page", content, user_id: null } })
      return result.entry
    }
    const save = async (id: string, revision: number, content: object) => {
      const { result } = await storefrontStudioSaveDraftWorkflow(
        getContainer()
      ).run({ input: { id, revision, content, user_id: null } })
      return result.entry
    }
    const publish = async (id: string, revision = 1) => {
      const { result } = await storefrontStudioPublishEntryWorkflow(
        getContainer()
      ).run({ input: { id, revision, user_id: null } })
      return result.entry
    }

    const asAdmin = () => ({ headers: { authorization: `Bearer ${login}` } })
    /** The answer to a request for a token, also when it is an error. */
    const postToken = async (
      id: string,
      body?: object,
      config: object = asAdmin()
    ) =>
      await api
        .post(`${ENTRIES}/${id}/preview-token`, body, config)
        .catch(({ response }) => response)
    const tokenFor = async (id: string, body?: object): Promise<string> => {
      const { status, data } = await postToken(id, body)
      expect(status).toBe(200)
      return data.token
    }

    /** The answer to a storefront, also when it is an error. */
    const get = async (path: string, headers: Headers = {}) =>
      await api
        .get(path, { headers: { ...storefront, ...headers } })
        .catch(({ response }) => response)
    /** `path` is the entry's id, and can have a query. */
    const getPreview = async (
      path: string,
      token?: string,
      headers: Headers = {}
    ) => {
      const response = await get(`${PREVIEW}/${path}`, {
        ...headers,
        ...(token !== undefined && { [TOKEN_HEADER]: token }),
      })
      expect(response.headers["cache-control"]).toBe("no-store")
      return response
    }
    /** The entry as the preview has it. */
    const preview = async (path: string, token: string): Promise<Row> => {
      const { status, data } = await getPreview(path, token)
      expect({ path, status }).toEqual({ path, status: 200 })
      expect(Object.keys(data)).toEqual(["entry"])
      return data.entry
    }
    const live = async (path: string): Promise<Row> => {
      const { status, data } = await get(`${PAGES}/${path}`)
      expect({ path, status }).toEqual({ path, status: 200 })
      return data.entry
    }
    const expectRefused = async (path: string, token?: string) => {
      const { status, data } = await getPreview(path, token)
      expect({ token, status, data }).toEqual({
        token,
        status: 401,
        data: {
          type: "unauthorized",
          code: "invalid_preview_token",
          message: expect.any(String),
        },
      })
    }
    const expectGone = async (path: string, token: string) => {
      const { status, data } = await getPreview(path, token)
      expect(status).toBe(404)
      expect(data).toEqual((await get(`${PAGES}/nope`)).data)
    }

    const createKey = async (channelIds: string[]): Promise<Headers> => {
      const container = getContainer()
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: channelIds },
      })
      return { "x-publishable-api-key": keys[0].token }
    }

    /** A page with everything in German but its SEO description. */
    const about = {
      title: "About us",
      slug: "about-us",
      fields: { seo_title: "About", seo_description: "Who we are" },
      translations: {
        "de-DE": {
          slug: "ueber-uns",
          title: text("Über uns"),
          fields: { seo_title: text("Über") },
        },
      },
      blocks: [
        {
          type: "rich_text",
          fields: { content: JSON.stringify(richText("Since 1990")) },
          translations: {
            "de-DE": { content: text(JSON.stringify(richText("Seit 1990"))) },
          },
        },
        {
          type: "hero",
          fields: {
            heading: "Hello",
            text: "Welcome",
            image: "image_1",
            button_label: "Contact",
            button_link: "/contact",
          },
          translations: {
            "de-DE": { heading: text("Hallo"), button_link: text("/kontakt") },
          },
        },
      ],
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      ;[webshop, outlet] = ["Webshop", "Outlet"].map(
        (name) => channels.find((channel) => channel.name === name)!.id
      )
      storefront = await createKey([webshop])

      // The one in the page above.
      await container
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .createImage({
          id: "image_1",
          file_id: "image_1.png",
          url: "https://files.example.com/image_1.png",
          name: "image_1.png",
          type: "image/png",
          size: 70,
          width: 1,
          height: 1,
          created_by: null,
        })

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: ["fr-FR", "de-DE", "en-US"].map((locale_code) => ({
          locale_code,
        })),
      })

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
      login = (await api.post("/auth/user/emailpass", anna)).data.token
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    describe("the admin routes", () => {
      it("list the storefronts of the option", async () => {
        const { status, data } = await api.get(
          "/admin/content/storefronts",
          asAdmin()
        )

        expect(status).toBe(200)
        expect(data).toEqual({
          storefronts: [
            {
              name: "Test storefront",
              url: process.env.STOREFRONT_URL || "http://localhost:8000",
              sales_channel_ids: null,
              preview_path: "/preview",
              page_path: "/:slug",
              product_path: "/products/:handle",
              paths: {
                page: "/:slug",
                collection: "/collections/:handle",
                category: "/categories/:handle",
                shop_location: "/locations/:slug",
                post: "/blog/:slug",
                post_category: "/blog/categories/:slug",
              },
            },
          ],
        })
      })

      it("give a token for 15 minutes", async () => {
        const { id } = await create({ title: "About us" })
        const before = Date.now()

        const { status, data, headers } = await postToken(id)

        expect(status).toBe(200)
        expect(data).toEqual({
          token: expect.any(String),
          expires_at: expect.any(String),
        })
        const expiresAt = Date.parse(data.expires_at)
        expect(expiresAt).toBeGreaterThanOrEqual(before + 15 * MINUTE)
        expect(expiresAt).toBeLessThanOrEqual(Date.now() + 15 * MINUTE)
        expect(headers["cache-control"]).toBe("no-store")
      })

      it("give none for an entry or a version that does not exist", async () => {
        const { id } = await create({ title: "About us", slug: "about-us" })

        expect((await postToken("sfentry_nope")).status).toBe(404)
        expect((await postToken(id, { version: 1 })).status).toBe(404)
        await publish(id)
        expect((await postToken(id, { version: 1 })).status).toBe(200)
        expect((await postToken(id, { version: 2 })).status).toBe(404)
        expect((await postToken(id, { version: null })).status).toBe(200)
        for (const body of [{ version: 0 }, { version: "1" }, { number: 1 }]) {
          const { status, data } = await postToken(id, body)
          expect({ body, status }).toEqual({ body, status: 400 })
          expect(data).not.toHaveProperty("token")
        }
      })

      it("refuse anyone without an admin login, also with a preview token", async () => {
        const { id } = await create({ title: "About us" })
        const token = await tokenFor(id)

        for (const headers of [
          {},
          { authorization: `Bearer ${token}` },
          { authorization: `Basic ${token}` },
          { [TOKEN_HEADER]: token },
        ]) {
          const answers = [
            await api
              .get("/admin/content/storefronts", { headers })
              .catch(({ response }) => response),
            await postToken(id, {}, { headers }),
            await api
              .get(`${ENTRIES}/${id}`, { headers })
              .catch(({ response }) => response),
          ]
          for (const { status, data } of answers) {
            expect(status).toBe(401)
            expect(data).toEqual({ message: "Unauthorized" })
          }
        }
      })
    })

    describe("a draft", () => {
      it("is shown before it was ever published", async () => {
        const { id, draft } = await create(about)
        const [content, first] = draft.blocks

        expect(await preview(id, await tokenFor(id))).toEqual({
          id,
          type: "page",
          product_id: null,
          collection_id: null,
          category_id: null,
          locale: null,
          title: "About us",
          slug: "about-us",
          alternates: [
            { locale: "en-US", slug: "about-us" },
            { locale: "de-DE", slug: "ueber-uns" },
            { locale: "fr-FR", slug: "about-us" },
          ],
          published_at: null,
          is_homepage: false,
          fields: {
            seo_title: "About",
            seo_description: "Who we are",
            seo_image: null,
            hide_from_search: false,
          },
          blocks: [
            {
              id: content.id,
              type: "rich_text",
              fields: { content: richText("Since 1990") },
            },
            {
              id: first.id,
              type: "hero",
              fields: {
                heading: "Hello",
                text: "Welcome",
                image: {
                  url: "https://files.example.com/image_1.png",
                  alt: "",
                  width: 1,
                  height: 1,
                },
                button_label: "Contact",
                button_link: { url: "/contact" },
              },
            },
          ],
        })
        // Still nowhere else.
        expect((await get(`${PAGES}/about-us`)).status).toBe(404)
        expect((await get(PAGES)).data.count).toBe(0)
      })

      it("is what the live page is once it is published", async () => {
        const { id } = await create(about)
        await publish(id)
        const token = await tokenFor(id)

        for (const [slug, query] of [
          ["about-us", ""],
          ["ueber-uns", "?locale=de-DE"],
          ["about-us", "?locale=fr-FR"],
        ]) {
          expect(await preview(`${id}${query}`, token)).toEqual(
            await live(`${slug}${query}`)
          )
        }
      })

      it("is shown as last saved, beside the unchanged live page", async () => {
        const { id, draft } = await create(about)
        const { published_at } = await publish(id)
        const before = await live("about-us")
        const token = await tokenFor(id)

        await save(id, 1, {
          title: "Who we are",
          slug: "who-we-are",
          blocks: [hero("New"), draft.blocks[1]],
        })

        const changed = await preview(id, token)
        expect(changed).toMatchObject({
          title: "Who we are",
          slug: "who-we-are",
          published_at,
          fields: { seo_title: "" },
        })
        expect(headings(changed)).toEqual(["New", "Hello"])
        expect(await live("about-us")).toEqual(before)
        expect((await get(`${PAGES}/who-we-are`)).status).toBe(404)

        // With the same token.
        await save(id, 2, { title: "Again" })
        expect((await preview(id, token)).title).toBe("Again")

        await storefrontStudioUnpublishEntryWorkflow(getContainer()).run({
          input: { id },
        })
        expect(await preview(id, token)).toMatchObject({
          title: "Again",
          published_at: null,
        })
      })

      it("can lack all that a publish needs", async () => {
        const { id } = await create({
          blocks: [
            { type: "hero", fields: { button_label: "Contact" } },
            { type: "rich_text" },
          ],
        })

        expect(await preview(id, await tokenFor(id))).toMatchObject({
          title: "",
          slug: "",
          alternates: [
            { locale: "en-US", slug: "" },
            { locale: "de-DE", slug: "" },
            { locale: "fr-FR", slug: "" },
          ],
          published_at: null,
          blocks: [
            {
              fields: {
                heading: "",
                text: "",
                button_label: "Contact",
                button_link: null,
              },
            },
            { fields: { content: null } },
          ],
        })
      })

      it("is shown without what is broken or no longer there", async () => {
        const { id } = await create({
          title: "Old",
          blocks: [hero("Hello", { fields: { button_link: "/a" } }), hero("B")],
        })
        // As if the block's type was removed, and a check became stricter.
        await dbConnection.raw(
          `update storefront_studio_entry_version set content =
             jsonb_set(
               jsonb_set(content, '{blocks,0,fields,button_link}', '"javascript:alert(1)"'),
               '{blocks,1,type}', '"gone"')
           where entry_id = ?`,
          [id]
        )

        const { blocks } = await preview(id, await tokenFor(id))

        expect(blocks).toHaveLength(1)
        expect(blocks[0].fields.button_link).toBeNull()
      })

      it("says whether it is the homepage", async () => {
        const { id } = await create(about)
        await publish(id)
        await storefrontStudioSetPlacementWorkflow(getContainer()).run({
          input: { role: "homepage", sales_channel_id: null, entry_id: id },
        })

        expect((await preview(id, await tokenFor(id))).is_homepage).toBe(true)
      })
    })

    describe("a published version", () => {
      it("is shown as it was, whatever the draft and the live page are", async () => {
        const { id } = await create(about)
        const first = await publish(id)
        const asPublished = await live("ueber-uns?locale=de-DE")
        await save(id, 1, { title: "Second", slug: "second" })
        const second = await publish(id, 2)
        await save(id, 2, { title: "Third", slug: "third" })

        const token = await tokenFor(id, { version: 1 })
        expect(await preview(`${id}?locale=de-DE`, token)).toEqual(asPublished)
        expect(await preview(id, token)).toMatchObject({
          title: "About us",
          published_at: first.published_at,
        })
        expect(
          await preview(id, await tokenFor(id, { version: 2 }))
        ).toMatchObject({ title: "Second", published_at: second.published_at })
        // Each token shows its own version and no other.
        expect((await preview(id, await tokenFor(id))).title).toBe("Third")
      })
    })

    describe("a language", () => {
      it("comes from the draft, with the original for what is missing", async () => {
        const { id, draft } = await create(about)
        await publish(id)
        await save(id, 1, {
          ...about,
          translations: { "de-DE": { title: text("Wir") } },
          blocks: draft.blocks,
        })
        const token = await tokenFor(id)

        const german = {
          locale: "de-DE",
          title: "Wir",
          slug: "about-us",
          fields: { seo_title: "About", seo_description: "Who we are" },
          blocks: [
            { fields: { content: richText("Seit 1990") } },
            {
              fields: {
                heading: "Hallo",
                text: "Welcome",
                button_label: "Contact",
                button_link: { url: "/kontakt" },
              },
            },
          ],
        }
        expect(await preview(`${id}?locale=de-DE`, token)).toMatchObject(german)
        const { data } = await getPreview(id, token, {
          "x-medusa-locale": "de-DE",
        })
        expect(data.entry).toMatchObject(german)
        // Not translated at all.
        expect(await preview(`${id}?locale=fr-FR`, token)).toEqual({
          ...(await preview(id, token)),
          locale: "fr-FR",
        })
      })

      it("is shown when it is off for the page", async () => {
        const { "de-DE": german } = about.translations
        const { id } = await create({
          ...about,
          translations: { "de-DE": { ...german, is_enabled: false } },
        })
        await publish(id)
        expect((await get(`${PAGES}/ueber-uns?locale=de-DE`)).status).toBe(404)

        expect(
          await preview(`${id}?locale=de-DE`, await tokenFor(id))
        ).toMatchObject({
          locale: "de-DE",
          title: "Über uns",
          slug: "ueber-uns",
          // Where the page is live, as on the live page.
          alternates: [
            { locale: "en-US", slug: "about-us" },
            { locale: "fr-FR", slug: "about-us" },
          ],
        })
      })

      it("has the original for a field that is switched off in Medusa", async () => {
        const { id } = await create(about)
        await publish(id)
        const token = await tokenFor(id)
        const medusa = getContainer().resolve(Modules.TRANSLATION)
        const switchOn = async (entity_type: string, fields: string[]) => {
          const [settings] = await medusa.listTranslationSettings({
            entity_type,
          })
          await medusa.updateTranslationSettings({ id: settings.id, fields })
        }
        const german = `${id}?locale=de-DE`

        await switchOn("storefront_studio_hero", ["heading"])

        const shown = await preview(german, token)
        expect(shown).toMatchObject({
          title: "Über uns",
          fields: { seo_title: "Über" },
        })
        expect(shown.blocks[1].fields).toMatchObject({
          heading: "Hallo",
          button_link: { url: "/contact" },
        })
        expect(shown).toEqual(await live("ueber-uns?locale=de-DE"))

        await switchOn("storefront_studio_entry", [])
        await switchOn("storefront_studio_page", ["seo_description"])

        const without = await preview(german, token)
        expect(without).toMatchObject({
          title: "About us",
          fields: { seo_title: "About" },
        })
        expect(without).toEqual(await live("ueber-uns?locale=de-DE"))
      })

      it("is the original for one that the store does not have, and its own", async () => {
        const { id } = await create({
          ...about,
          translations: {
            ...about.translations,
            "it-IT": { slug: "chi-siamo", title: text("Chi siamo") },
          },
        })
        const token = await tokenFor(id)
        const original = await preview(id, token)
        expect(original.locale).toBeNull()

        for (const locale of ["it-IT", "en-US", "nonsense"]) {
          expect(await preview(`${id}?locale=${locale}`, token)).toEqual(
            original
          )
        }
      })

      it("has only its own blocks", async () => {
        const { id } = await create({
          title: "About",
          blocks: [
            hero("all"),
            hero("original", { locales: ["original"] }),
            hero("German", { locales: ["de-DE"] }),
            hero("none", { locales: [] }),
          ],
        })
        const token = await tokenFor(id)
        const shown = async (query: string) =>
          headings(await preview(`${id}${query}`, token))

        expect(await shown("")).toEqual(["all", "original"])
        expect(await shown("?locale=de-DE")).toEqual(["all", "German"])
        expect(await shown("?locale=fr-FR")).toEqual(["all"])
      })
    })

    describe("the sales channels", () => {
      it("of the key have to include one of the draft's", async () => {
        const inOutlet = { title: "Sale", sales_channel_ids: [outlet] }
        const { id } = await create(inOutlet)
        const token = await tokenFor(id)

        await expectGone(id, token)
        storefront = await createKey([webshop, outlet])
        expect((await preview(id, token)).title).toBe("Sale")
        expect(
          (await preview(`${id}?sales_channel_id=${outlet}`, token)).title
        ).toBe("Sale")
        await expectGone(`${id}?sales_channel_id=${webshop}`, token)
      })

      it("are those of the draft now, and of a version then", async () => {
        const page = (sales_channel_ids: string[] | null) => ({
          title: "Sale",
          slug: "sale",
          sales_channel_ids,
        })
        const { id } = await create(page([webshop]))
        await publish(id)
        const token = await tokenFor(id)
        const versionToken = await tokenFor(id, { version: 1 })
        expect((await getPreview(id, token)).status).toBe(200)

        await save(id, 1, page([outlet]))

        await expectGone(id, token)
        expect((await getPreview(id, versionToken)).status).toBe(200)
        await save(id, 2, page([]))
        await expectGone(id, token)
        await save(id, 3, page(null))
        expect((await getPreview(id, token)).status).toBe(200)
      })

      it("are never in the answer", async () => {
        const { id } = await create({
          title: "Sale",
          sales_channel_ids: [webshop],
        })
        const entry = await preview(id, await tokenFor(id))
        expect(JSON.stringify(entry)).not.toContain(webshop)
      })

      it("are refused as on the other store routes", async () => {
        const { id } = await create(about)
        const token = await tokenFor(id)

        for (const query of [
          `sales_channel_id=${outlet}`,
          "nope=1",
          `token=${token}`,
        ]) {
          const { status, data } = await getPreview(`${id}?${query}`, token)
          expect({ query, status }).toEqual({ query, status: 400 })
          expect(data).not.toHaveProperty("entry")
        }
      })
    })

    describe("the description of a product", () => {
      const product = () => getContainer().resolve(Modules.PRODUCT)
      /** One that is not published, with a draft in two languages. */
      const createDescribed = async (
        channelIds = [webshop],
        handle = "shirt"
      ) => {
        const container = getContainer()
        const [{ id: productId }] = await product().createProducts([
          { title: "Shirt", handle, status: ProductStatus.DRAFT },
        ])
        for (const id of channelIds) {
          await linkProductsToSalesChannelWorkflow(container).run({
            input: { id, add: [productId] },
          })
        }
        const { result } = await storefrontStudioCreateEntryWorkflow(
          container
        ).run({
          input: { type: "product", product_id: productId, user_id: null },
        })
        const { id } = result.entry
        const { draft } = await save(id, 1, {
          fields: { description: JSON.stringify(richText("Soft linen")) },
          translations: {
            "de-DE": {
              is_enabled: false,
              fields: {
                description: text(JSON.stringify(richText("Weiches Leinen"))),
              },
            },
          },
          blocks: [hero("Care")],
        })
        return { id, productId, block: draft.blocks[0].id }
      }
      const setStatus = async (id: string, status: ProductStatus) =>
        await product().updateProducts(id, { status })

      it("is shown before the product is published", async () => {
        const { id, productId, block } = await createDescribed()
        const token = await tokenFor(id)

        const alternates = [
          { locale: "en-US", slug: "" },
          { locale: "fr-FR", slug: "" },
        ]
        expect(await preview(id, token)).toEqual({
          id,
          type: "product",
          product_id: productId,
          collection_id: null,
          category_id: null,
          locale: null,
          title: "",
          slug: "",
          alternates,
          published_at: null,
          is_homepage: false,
          fields: { description: richText("Soft linen") },
          blocks: [
            {
              id: block,
              type: "hero",
              fields: {
                heading: "Care",
                text: "",
                image: null,
                button_label: "",
                button_link: null,
              },
            },
          ],
        })
        // Also in a language that is off, as for a page.
        expect(await preview(`${id}?locale=de-DE`, token)).toMatchObject({
          locale: "de-DE",
          alternates,
          fields: { description: richText("Weiches Leinen") },
        })
        const { status } = await get(`/store/content/products/${productId}`)
        expect(status).toBe(404)
      })

      it("is what visitors see once both are published", async () => {
        const { id, productId } = await createDescribed()
        await publish(id, 2)
        await setStatus(productId, ProductStatus.PUBLISHED)
        const { status, data } = await get(
          `/store/content/products/${productId}`
        )
        expect(status).toBe(200)

        const versionToken = await tokenFor(id, { version: 1 })
        for (const token of [await tokenFor(id), versionToken]) {
          expect(await preview(id, token)).toEqual(data.entry)
        }

        // An earlier version too, whatever the status is since.
        await save(id, 2, {
          fields: { description: JSON.stringify(richText("Newer")) },
        })
        await setStatus(productId, ProductStatus.DRAFT)
        expect(await preview(id, versionToken)).toEqual(data.entry)
        expect((await preview(id, await tokenFor(id))).fields).toEqual({
          description: richText("Newer"),
        })
      })

      it("needs a key with one of the product's channels", async () => {
        const { id, productId } = await createDescribed([outlet])
        await publish(id, 2)
        const tokens = [await tokenFor(id), await tokenFor(id, { version: 1 })]
        const both = await createKey([webshop, outlet])
        const own = storefront

        for (const status of [ProductStatus.DRAFT, ProductStatus.PUBLISHED]) {
          await setStatus(productId, status)
          for (const token of tokens) {
            storefront = own
            await expectGone(id, token)
            storefront = both
            await preview(id, token)
            await preview(`${id}?sales_channel_id=${outlet}`, token)
            await expectGone(`${id}?sales_channel_id=${webshop}`, token)
          }
        }
        // And the token, as for a page.
        await expectRefused(id)

        const nowhere = await createDescribed([], "nowhere")
        await expectGone(nowhere.id, await tokenFor(nowhere.id))
      })

      it("is gone with its product", async () => {
        const { id, productId } = await createDescribed()
        const token = await tokenFor(id)
        await preview(id, token)

        // Without an event, so the description is still there.
        await product().softDeleteProducts([productId])

        await expectGone(id, token)
      })

      it("stays hidden when it is not known whose it is", async () => {
        const { id } = await createDescribed()
        await publish(id, 2)
        const tokens = [await tokenFor(id), await tokenFor(id, { version: 1 })]

        // Nothing does this, but its channels could not be asked for then.
        await dbConnection.raw(
          "update storefront_studio_entry set record_id = null where id = ?",
          [id]
        )

        for (const token of tokens) {
          await expectGone(id, token)
        }
      })
    })

    describe("a token", () => {
      it("is needed, unchanged and for this entry", async () => {
        const { id } = await create(about)
        const other = await create({ title: "Other" })
        const token = await tokenFor(id)
        const [content, signature] = token.split(".")
        const forOther = Buffer.from(content, "base64url")
          .toString()
          .replace(id, other.id)

        await expectRefused(id)
        await expectRefused(id, "")
        await expectRefused(id, "nonsense")
        await expectRefused(id, `${token}x`)
        await expectRefused(id, await tokenFor(other.id))
        await expectRefused(
          other.id,
          `${Buffer.from(forOther).toString("base64url")}.${signature}`
        )
        await expectRefused("sfentry_nope", token)
        // Only the header counts.
        const { status } = await get(`${PREVIEW}/${id}`, {
          authorization: `Bearer ${token}`,
        })
        expect(status).toBe(401)
        expect((await getPreview(id, token)).status).toBe(200)
      })

      it("cannot be an admin's login", async () => {
        const { id } = await create(about)
        await expectRefused(id, login)
        const { status } = await getPreview(id, undefined, {
          authorization: `Bearer ${login}`,
        })
        expect(status).toBe(401)
      })

      it("expires", async () => {
        const { id } = await create(about)
        const token = await tokenFor(id)
        const now = Date.now()

        const clock = jest.spyOn(Date, "now")
        clock.mockReturnValue(now + 14 * MINUTE)
        expect((await getPreview(id, token)).status).toBe(200)
        clock.mockReturnValue(now + 15 * MINUTE)
        await expectRefused(id, token)
      })

      it("shows nothing of a page that was deleted", async () => {
        const { id } = await create(about)
        await publish(id)
        const tokens = [await tokenFor(id), await tokenFor(id, { version: 1 })]

        await storefrontStudioDeleteEntryWorkflow(getContainer()).run({
          input: { id },
        })

        for (const token of tokens) {
          await expectGone(id, token)
        }
      })

      it("does not replace the publishable key", async () => {
        const { id } = await create(about)
        const { status, data } = await api
          .get(`${PREVIEW}/${id}`, {
            headers: { [TOKEN_HEADER]: await tokenFor(id) },
          })
          .catch(({ response }) => response)

        // Medusa's own answer, before the plugin's middleware.
        expect(status).toBe(400)
        expect(data).not.toHaveProperty("entry")
      })
    })
  },
})
