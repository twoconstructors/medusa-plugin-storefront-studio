/** What a storefront gets of a product's description, and when. */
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
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const PRODUCTS = "/store/content/products"
const DE = "de-DE"
const FR = "fr-FR"
const { DRAFT, PROPOSED, PUBLISHED, REJECTED } = ProductStatus

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Storefront = { headers: Record<string, string> }
    /** The ids of two sales channels. */
    let webshop: string
    let outlet: string
    /** Its key has the webshop only. */
    let storefront: Storefront
    /** For their handles, which no two products can share. */
    let productCount = 0

    const products = () => getContainer().resolve(Modules.PRODUCT)

    const documentOf = (text: string) => ({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    })
    const rich = (text: string) => JSON.stringify(documentOf(text))
    const hero = (heading: string, german?: string) => ({
      type: "hero",
      fields: { heading },
      ...(german && { translations: { [DE]: { heading: { value: german } } } }),
    })

    /** A product that visitors of these channels can see. */
    const addProduct = async (
      channelIds = [webshop],
      status: ProductStatus = PUBLISHED
    ): Promise<string> => {
      const [{ id }] = await products().createProducts([
        {
          title: "Shirt",
          handle: `shirt-${++productCount}`,
          status,
          description: "Medusa's own.",
        },
      ])
      await setChannels(id, channelIds)
      return id
    }
    const setChannels = async (
      productId: string,
      add: string[],
      remove: string[] = []
    ) => {
      for (const [channelIds, key] of [
        [add, "add"],
        [remove, "remove"],
      ] as const) {
        for (const id of channelIds) {
          await linkProductsToSalesChannelWorkflow(getContainer()).run({
            input: { id, [key]: [productId] },
          })
        }
      }
    }
    const setStatus = async (productId: string, status: ProductStatus) =>
      await products().updateProducts(productId, { status })

    const create = async (product_id: string): Promise<Row> => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({ input: { type: "product", product_id, user_id: null } })
      return result.entry
    }
    const save = async (
      id: string,
      revision: number,
      content: object
    ): Promise<Row> => {
      const { result } = await storefrontStudioSaveDraftWorkflow(
        getContainer()
      ).run({ input: { id, revision, content, user_id: null } })
      return result.entry
    }
    const publish = async (id: string, revision: number): Promise<Row> => {
      const { result } = await storefrontStudioPublishEntryWorkflow(
        getContainer()
      ).run({ input: { id, revision, user_id: null } })
      return result.entry
    }
    /** A description of the product that is live. */
    const describeProduct = async (
      productId: string,
      content: object = { fields: { description: rich("Soft linen") } }
    ): Promise<Row> => {
      const { id } = await create(productId)
      await save(id, 1, content)
      return await publish(id, 2)
    }

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, from = storefront): Promise<Row> =>
      await api.get(path, from).catch(({ response }) => response)
    /** The entry for a product. `path` can have a query. */
    const visit = async (path: string, from?: Storefront): Promise<Row> => {
      const { status, data } = await get(`${PRODUCTS}/${path}`, from)
      expect({ path, status }).toEqual({ path, status: 200 })
      expect(Object.keys(data)).toEqual(["entry"])
      return data.entry
    }
    /** The one answer for whatever visitors cannot see. */
    const expectNothing = async (path: string, from?: Storefront) => {
      const { status, data } = await get(`${PRODUCTS}/${path}`, from)
      expect({ path, status, data }).toEqual({
        path,
        status: 404,
        data: {
          type: "not_found",
          message: "There is no published content at this address.",
        },
      })
    }

    const createStorefront = async (
      channelIds: string[]
    ): Promise<Storefront> => {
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
    const setLanguages = async (...codes: string[]) => {
      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    }

    beforeEach(async () => {
      const { result: channels } = await createSalesChannelsWorkflow(
        getContainer()
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      ;[webshop, outlet] = ["Webshop", "Outlet"].map(
        (name) => channels.find((channel) => channel.name === name)!.id
      )
      storefront = await createStorefront([webshop])
      await setLanguages("en-US", DE, FR)
    })

    it("is the description with its blocks, without the product's own", async () => {
      const shirt = await addProduct()
      const { id, published_at, draft } = await describeProduct(shirt, {
        fields: { description: rich("Soft linen") },
        blocks: [hero("Care"), hero("Size")],
      })
      const [care, size] = draft.blocks

      const { status, data } = await get(`${PRODUCTS}/${shirt}`)

      const fields = {
        text: "",
        image: null,
        button_label: "",
        button_link: null,
      }
      expect(status).toBe(200)
      expect(data).toEqual({
        entry: {
          id,
          type: "product",
          product_id: shirt,
          collection_id: null,
          category_id: null,
          locale: null,
          title: "",
          slug: "",
          alternates: [
            { locale: "en-US", slug: "" },
            { locale: DE, slug: "" },
            { locale: FR, slug: "" },
          ],
          published_at,
          is_homepage: false,
          fields: { description: documentOf("Soft linen") },
          blocks: [
            { id: care.id, type: "hero", fields: { heading: "Care", ...fields } },
            { id: size.id, type: "hero", fields: { heading: "Size", ...fields } },
          ],
        },
      })
    })

    it("does not show a change to the draft until it is published", async () => {
      const shirt = await addProduct()
      const { id } = await describeProduct(shirt)
      const before = await visit(shirt)

      await save(id, 2, { fields: { description: rich("Newer") } })
      expect(await visit(shirt)).toEqual(before)

      await publish(id, 3)
      expect((await visit(shirt)).fields).toEqual({
        description: documentOf("Newer"),
      })
    })

    it("gives the same 404 whatever the reason", async () => {
      for (const status of [DRAFT, PROPOSED, REJECTED]) {
        const hidden = await addProduct([webshop], status)
        await describeProduct(hidden)
        await expectNothing(hidden)
      }

      const elsewhere = await addProduct([outlet])
      await describeProduct(elsewhere)
      await expectNothing(elsewhere)

      const nowhere = await addProduct([])
      await describeProduct(nowhere)
      await expectNothing(nowhere)

      const undescribed = await addProduct()
      await expectNothing(undescribed)
      const { id } = await create(undescribed)
      // Only a draft.
      await expectNothing(undescribed)
      await publish(id, 1)
      await visit(undescribed)
      await storefrontStudioUnpublishEntryWorkflow(getContainer()).run({
        input: { id },
      })
      await expectNothing(undescribed)

      const off = await addProduct()
      await describeProduct(off, {
        fields: { description: rich("Soft linen") },
        translations: { [DE]: { is_enabled: false } },
      })
      await expectNothing(`${off}?locale=${DE}`)

      // Without an event, so its description is still there.
      const deleted = await addProduct()
      await describeProduct(deleted)
      await products().softDeleteProducts([deleted])
      await expectNothing(deleted)

      // PostgreSQL cannot take the second one.
      for (const nothing of ["prod_nope", "%00", id]) {
        await expectNothing(nothing)
      }
      // The routes that find entries by their address say the same.
      const visible = await addProduct()
      await describeProduct(visible)
      const { data } = await get(`${PRODUCTS}/prod_nope`)
      for (const path of ["product", "product/", `product/${visible}`]) {
        const answer = await get(`/store/content/entries/${path}`)
        expect({ path, status: answer.status, data: answer.data }).toEqual({
          path,
          status: 404,
          data,
        })
      }
    })

    it("follows the product's status, whatever it was on the publish", async () => {
      const shirt = await addProduct([webshop], DRAFT)
      await describeProduct(shirt)
      await expectNothing(shirt)

      await setStatus(shirt, PUBLISHED)
      const shown = await visit(shirt)
      expect(shown.product_id).toBe(shirt)

      await setStatus(shirt, DRAFT)
      await expectNothing(shirt)
      await setStatus(shirt, PUBLISHED)
      expect(await visit(shirt)).toEqual(shown)
    })

    describe("the sales channels", () => {
      it("are the product's now", async () => {
        const shirt = await addProduct([outlet])
        await describeProduct(shirt)
        await expectNothing(shirt)

        await setChannels(shirt, [webshop])
        await visit(shirt)

        await setChannels(shirt, [], [webshop])
        await expectNothing(shirt)
        await visit(shirt, await createStorefront([outlet]))
      })

      it("can be several, of the product and of the key", async () => {
        const both = await addProduct([webshop, outlet])
        const single = await addProduct([outlet])
        await describeProduct(both)
        await describeProduct(single)
        const several = await createStorefront([webshop, outlet])

        // Never ambiguous, because a product has one description.
        const shown = await visit(both)
        expect(await visit(both, several)).toEqual(shown)
        for (const id of [webshop, outlet]) {
          expect(await visit(`${both}?sales_channel_id=${id}`, several)).toEqual(
            shown
          )
        }

        await visit(single, several)
        await visit(`${single}?sales_channel_id=${outlet}`, several)
        await expectNothing(`${single}?sales_channel_id=${webshop}`, several)
        expect(JSON.stringify(shown)).not.toMatch(
          new RegExp(`${webshop}|${outlet}`)
        )
      })

      it("are refused as on the other store routes", async () => {
        const shirt = await addProduct([webshop, outlet])
        await describeProduct(shirt)

        for (const query of [`sales_channel_id=${outlet}`, "nope=1"]) {
          const { status, data } = await get(`${PRODUCTS}/${shirt}?${query}`)
          expect({ query, status }).toEqual({ query, status: 400 })
          expect(data).not.toHaveProperty("entry")
        }
        const path = `${PRODUCTS}/${shirt}`
        expect((await get(path, { headers: {} })).status).toBe(400)
        expect((await get(path, await createStorefront([]))).status).toBe(400)
      })
    })

    describe("a language", () => {
      const content = {
        fields: { description: rich("Soft linen") },
        translations: {
          [DE]: { fields: { description: { value: rich("Weiches Leinen") } } },
        },
        blocks: [hero("Care", "Pflege"), hero("Size")],
      }
      const textsOf = ({ locale, fields, blocks }: Row) => [
        locale,
        fields.description.content[0].content[0].text,
        ...blocks.map(({ fields }: Row) => fields.heading),
      ]

      it("has its texts, and the original for what is missing", async () => {
        const shirt = await addProduct()
        await describeProduct(shirt, content)
        const original = await visit(shirt)
        expect(textsOf(original)).toEqual([null, "Soft linen", "Care", "Size"])

        const german = await visit(`${shirt}?locale=${DE}`)
        expect(textsOf(german)).toEqual([DE, "Weiches Leinen", "Pflege", "Size"])
        expect(german).toMatchObject({ product_id: shirt, title: "", slug: "" })
        const byHeader = await get(`${PRODUCTS}/${shirt}`, {
          headers: { ...storefront.headers, "x-medusa-locale": DE },
        })
        expect(byHeader.data.entry).toEqual(german)
        // Not translated at all.
        expect(await visit(`${shirt}?locale=${FR}`)).toEqual({
          ...original,
          locale: FR,
        })
      })

      it("that is off has nothing, and the others do not name it", async () => {
        const shirt = await addProduct()
        await describeProduct(shirt, {
          ...content,
          translations: { [DE]: { ...content.translations[DE], is_enabled: false } },
        })

        await expectNothing(`${shirt}?locale=${DE}`)
        for (const query of ["", `?locale=${FR}`]) {
          expect((await visit(`${shirt}${query}`)).alternates).toEqual([
            { locale: "en-US", slug: "" },
            { locale: FR, slug: "" },
          ])
        }
      })

      it("that the store has removed gives the original, also when it was off", async () => {
        const shirt = await addProduct()
        await describeProduct(shirt, content)
        const cap = await addProduct()
        await describeProduct(cap, {
          ...content,
          translations: { [DE]: { is_enabled: false } },
        })

        await setLanguages("en-US", FR)

        for (const id of [shirt, cap]) {
          const original = await visit(id)
          expect(original.alternates).toEqual([
            { locale: "en-US", slug: "" },
            { locale: FR, slug: "" },
          ])
          expect(await visit(`${id}?locale=${DE}`)).toEqual(original)
          expect(original.locale).toBeNull()
        }
      })
    })

    it("is never half old and half new", async () => {
      const shirt = await addProduct()
      const { id } = await describeProduct(shirt, {
        fields: { description: rich("Old") },
        blocks: [hero("Old")],
      })
      // Lets the request read the entry, and then makes it wait for the block.
      const publisher = await dbConnection.transaction()
      await publisher.raw(
        "lock table storefront_studio_hero in access exclusive mode"
      )
      const request = visit(shirt)
      let waiting = 0
      for (let tries = 0; waiting < 1 && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        waiting = rows[0].count
      }
      await publisher.raw(
        "update storefront_studio_product_description set description = ? where entry_id = ?",
        [rich("New"), id]
      )
      await publisher.raw(
        "update storefront_studio_hero set heading = 'New' where entry_id = ?",
        [id]
      )
      await publisher.commit()

      const shown = (entry: Row) => [
        entry.fields.description,
        entry.blocks[0].fields.heading,
      ]
      expect(shown(await request)).toEqual([documentOf("Old"), "Old"])
      expect(waiting).toBe(1)
      expect(shown(await visit(shirt))).toEqual([documentOf("New"), "New"])
    })
  },
})
