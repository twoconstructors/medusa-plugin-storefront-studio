/** What a storefront gets of the content of a collection or a category, and when. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const CONTENT = "/store/content"
const PATHS = { collection: "collections", category: "categories" } as const
const DE = "de-DE"
type Kind = keyof typeof PATHS

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    /** Each has a key of its own. */
    let storefront: Config
    let outlet: Config
    let webshopId: string

    const products = () => getContainer().resolve(Modules.PRODUCT)

    const documentOf = (text: string) => ({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    })
    const rich = (text: string) => JSON.stringify(documentOf(text))

    const addRecord = async (kind: Kind): Promise<string> =>
      kind === "collection"
        ? (await products().createProductCollections([{ title: "Summer" }]))[0]
            .id
        : await addCategory("Shirts")
    const addCategory = async (
      name: string,
      parent_category_id?: string
    ): Promise<string> => {
      const [{ id }] = await products().createProductCategories([
        { name, parent_category_id, is_active: true },
      ])
      return id
    }

    /** The entry of the record with this draft, which is not live. */
    const describeRecord = async (
      kind: Kind,
      id: string,
      content: object = { fields: { description: rich("Light") } }
    ): Promise<Row> => {
      const container = getContainer()
      const { result: created } = await storefrontStudioCreateEntryWorkflow(
        container
      ).run({ input: { type: kind, [`${kind}_id`]: id, user_id: null } })
      const { result: saved } = await storefrontStudioSaveDraftWorkflow(
        container
      ).run({
        input: { id: created.entry.id, revision: 1, content, user_id: null },
      })
      return saved.entry
    }
    const publish = async ({ id, draft }: Row): Promise<Row> => {
      const { result } = await storefrontStudioPublishEntryWorkflow(
        getContainer()
      ).run({ input: { id, revision: draft.revision, user_id: null } })
      return result.entry
    }

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, from = storefront): Promise<Row> =>
      await api
        .get(`${CONTENT}/${path}`, from)
        .catch(({ response }) => response)
    const visit = async (path: string, from?: Config): Promise<Row> => {
      const { status, data } = await get(path, from)
      expect({ path, status }).toEqual({ path, status: 200 })
      return data.entry
    }
    const NOTHING = {
      status: 404,
      data: {
        type: "not_found",
        message: "There is no published content at this address.",
      },
    }
    /** The one answer for whatever visitors cannot see. */
    const expectNothing = async (path: string, from?: Config) =>
      expect({ path, ...(await get(path, from)) }).toMatchObject({
        path,
        ...NOTHING,
      })

    const createStorefront = async (channelId: string): Promise<Config> => {
      const container = getContainer()
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channelId] },
      })
      return { headers: { "x-publishable-api-key": keys[0].token } }
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      const idOf = (name: string) =>
        channels.find((channel) => channel.name === name)!.id
      webshopId = idOf("Webshop")
      storefront = await createStorefront(webshopId)
      outlet = await createStorefront(idOf("Outlet"))
      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: ["en-US", DE].map((locale_code) => ({
          locale_code,
        })),
      })
    })

    describe.each(["collection", "category"] as const)("of a %s", (kind) => {
      const base = PATHS[kind]

      it("is the text with its blocks, in every channel", async () => {
        const id = await addRecord(kind)
        const draft = await describeRecord(kind, id, {
          fields: { description: rich("Light") },
          translations: {
            [DE]: { fields: { description: { value: rich("Leicht") } } },
          },
          blocks: [{ type: "hero", fields: { heading: "Sale" } }],
        })
        await expectNothing(`${base}/${id}`)
        await publish(draft)

        const entry = await visit(`${base}/${id}`)

        expect(entry).toEqual({
          id: draft.id,
          type: kind,
          product_id: null,
          collection_id: null,
          category_id: null,
          [`${kind}_id`]: id,
          locale: null,
          title: "",
          slug: "",
          alternates: [
            { locale: "en-US", slug: "" },
            { locale: DE, slug: "" },
          ],
          published_at: expect.any(String),
          is_homepage: false,
          fields: { description: documentOf("Light") },
          blocks: [
            {
              id: expect.any(String),
              type: "hero",
              fields: expect.objectContaining({ heading: "Sale" }),
            },
          ],
        })
        expect(await visit(`${base}/${id}`, outlet)).toEqual(entry)
        expect(await visit(`${base}/${id}?locale=${DE}`)).toMatchObject({
          locale: DE,
          fields: { description: documentOf("Leicht") },
        })
      })

      it("can have no text, and can be off in a language", async () => {
        const id = await addRecord(kind)
        await publish(
          await describeRecord(kind, id, {
            fields: { description: "" },
            translations: { [DE]: { is_enabled: false } },
          })
        )

        expect((await visit(`${base}/${id}`)).fields).toEqual({
          description: null,
        })
        await expectNothing(`${base}/${id}?locale=${DE}`)
      })

      it("is at no other address, and gone with the record", async () => {
        const id = await addRecord(kind)
        const { id: entryId } = await publish(await describeRecord(kind, id))

        const other = kind === "collection" ? "categories" : "collections"
        for (const path of [
          `${base}/nope`,
          `${base}/%00`,
          `${base}/${entryId}`,
          `${other}/${id}`,
          `products/${id}`,
          `entries/${kind}`,
          `entries/${kind}/${id}`,
        ]) {
          await expectNothing(path)
        }
        expect((await get(`${base}/${id}?nope=1`)).status).toBe(400)
        expect((await get(`${base}/${id}`, { headers: {} })).status).toBe(400)

        // Without the event that would delete the entry too.
        await (kind === "collection"
          ? products().softDeleteProductCollections([id])
          : products().softDeleteProductCategories([id]))
        await expectNothing(`${base}/${id}`)
      })
    })

    it("is hidden with a category, or one above it, that is hidden", async () => {
      const top = await addCategory("Clothes")
      const middle = await addCategory("Tops", top)
      const shirts = await addCategory("Shirts", middle)
      await publish(await describeRecord("category", shirts))
      const path = `categories/${shirts}`
      await visit(path)

      for (const id of [top, middle, shirts]) {
        for (const hidden of [{ is_active: false }, { is_internal: true }]) {
          await products().updateProductCategories(id, hidden)
          await expectNothing(path)
          await products().updateProductCategories(id, {
            is_active: true,
            is_internal: false,
          })
          await visit(path)
        }
      }
      // Moved below one that is hidden.
      const attic = await addCategory("Attic")
      await products().updateProductCategories(attic, { is_active: false })
      await products().updateProductCategories(middle, {
        parent_category_id: attic,
      })
      await expectNothing(path)
    })

    describe("the preview", () => {
      const tokenFor = async (id: string): Promise<string> => {
        const container = getContainer()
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
        const { data: login } = await api.post("/auth/user/emailpass", anna)
        const { data } = await api.post(
          `/admin/content/entries/${id}/preview-token`,
          {},
          { headers: { authorization: `Bearer ${login.token}` } }
        )
        return data.token
      }

      it("shows a category that is hidden, until it is gone", async () => {
        const shirts = await addCategory("Shirts")
        await products().updateProductCategories(shirts, { is_active: false })
        const { id } = await describeRecord("category", shirts)
        const token = await tokenFor(id)
        const config = {
          headers: {
            ...outlet.headers,
            "x-storefront-studio-preview-token": token,
          },
        }

        expect(await visit(`preview/${id}`, config)).toMatchObject({
          type: "category",
          category_id: shirts,
          published_at: null,
          fields: { description: documentOf("Light") },
        })
        await expectNothing(`categories/${shirts}`)

        await products().softDeleteProductCategories([shirts])
        await expectNothing(`preview/${id}`, config)
      })

      it("shows a collection, until it is gone", async () => {
        const summer = await addRecord("collection")
        const { id } = await describeRecord("collection", summer)
        const config = {
          headers: {
            ...storefront.headers,
            "x-storefront-studio-preview-token": await tokenFor(id),
          },
        }

        expect(await visit(`preview/${id}`, config)).toMatchObject({
          type: "collection",
          collection_id: summer,
        })
        await products().softDeleteProductCollections([summer])
        await expectNothing(`preview/${id}`, config)
      })
    })

    it("has a contact form, while visitors can see it", async () => {
      const shirts = await addCategory("Shirts")
      const summer = await addRecord("collection")
      const addForm = async (kind: Kind, id: string): Promise<string> => {
        const entry = await publish(
          await describeRecord(kind, id, {
            blocks: [
              {
                type: "contact_form",
                fields: { heading: "Ask us", success_message: "Thanks" },
              },
            ],
          })
        )
        return `${CONTENT}/forms/${entry.id}/${entry.draft.blocks[0].id}`
      }
      const send = async (path: string): Promise<number> =>
        await api
          .post(
            path,
            { name: "Ilze", email: "ilze@example.com", message: "Hello" },
            storefront
          )
          .then(({ status }) => status)
          .catch(({ response }) => response.status)
      const ofCategory = await addForm("category", shirts)
      const ofCollection = await addForm("collection", summer)

      expect(await send(ofCategory)).toBe(200)
      expect(await send(ofCollection)).toBe(200)
      await products().updateProductCategories(shirts, { is_active: false })
      expect(await send(ofCategory)).toBe(404)
      await products().softDeleteProductCollections([summer])
      expect(await send(ofCollection)).toBe(404)

      const messages = await getContainer()
        .resolve<any>("storefrontStudio")
        .listStorefrontStudioFormSubmissions({}, { order: { entry_type: "ASC" } })
      expect(messages).toMatchObject([
        {
          entry_type: "category",
          entry_title: "Shirts",
          sales_channel_id: webshopId,
        },
        {
          entry_type: "collection",
          entry_title: "Summer",
          sales_channel_id: webshopId,
        },
      ])
    })
  },
})
