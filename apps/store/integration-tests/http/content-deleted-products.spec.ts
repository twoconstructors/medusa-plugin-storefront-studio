/** What happens to a product's description when the product is deleted in Medusa. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createUserAccountWorkflow,
  deleteProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  EntryEvents,
  storefrontStudioDeleteProductDescriptionWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"
const TABLES = [
  "storefront_studio_entry",
  "storefront_studio_entry_locale",
  "storefront_studio_entry_translation",
  "storefront_studio_entry_version",
  "storefront_studio_hero",
  "storefront_studio_image_usage",
  "storefront_studio_product_description",
]

const failStep = createStep(
  "test-fail-deleted-products",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingDeleteWorkflow = createWorkflow(
  "failing-delete-products",
  function (input: { ids: string[] }) {
    const deleted = deleteProductsWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(deleted)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    let events: Row[]

    const products = () => getContainer().resolve(Modules.PRODUCT)
    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const post = async (path: string, body: object = {}): Promise<Row> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    /** The entry of a change that has to succeed. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data.entry
    }
    const tryToCreate = async (product_id: string): Promise<Row> =>
      await post("", { type: "product", product_id })
    const create = async (product_id: string): Promise<Row> =>
      await change("", { type: "product", product_id })
    const publish = async ({ id, draft }: Row): Promise<Row> =>
      await change(`/${id}/publish`, { revision: draft.revision })

    /** Products with a description in Medusa, also in German. */
    const addProducts = async (...titles: string[]): Promise<string[]> => {
      const made = await products().createProducts(
        titles.map((title) => ({ title, description: `About the ${title}.` }))
      )
      await medusa().createTranslations(
        made.map(({ id, title }) => ({
          reference: "product",
          reference_id: id,
          locale_code: DE,
          translations: { description: `Über ${title}.` },
        }))
      )
      return made.map(({ id }) => id)
    }
    const deleteProducts = async (...ids: string[]) =>
      await deleteProductsWorkflow(getContainer()).run({ input: { ids } })

    const rows = async (table: string): Promise<Row[]> =>
      (await dbConnection.raw("select * from ?? order by id", [table])).rows
    /** Everything that the plugin has stored, and its texts in Medusa. */
    const everything = async (): Promise<Record<string, Row[]>> => {
      const found: Record<string, Row[]> = {}
      for (const table of TABLES) {
        found[table] = await rows(table)
      }
      found.texts = (await rows("translation")).filter(
        ({ reference, deleted_at }) =>
          reference.startsWith("storefront_studio_") && deleted_at === null
      )
      return found
    }
    const NOTHING = Object.fromEntries(
      [...TABLES, "texts"].map((table) => [table, []])
    )
    const described = async (): Promise<string[]> =>
      (await rows("storefront_studio_entry")).map(({ record_id }) => record_id)

    const until = async (isDone: () => boolean | Promise<boolean>) => {
      for (let tries = 0; tries < 200; tries++) {
        if (await isDone()) {
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
      throw new Error("It did not happen")
    }
    /** Waits until one change waits for a lock in the database. */
    const untilOneWaits = async () =>
      await until(async () => {
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        return rows[0].count === 1
      })
    /** Waits until only these products have a description. */
    const untilDescribed = async (...ids: string[]) => {
      const wanted = [...ids].sort().join()
      await until(async () => (await described()).sort().join() === wanted)
    }

    const record = async ({ data }: { data: Row }) => {
      events.push(data)
    }
    const subscriber = { subscriberId: "test-deleted-descriptions" }

    beforeEach(async () => {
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
      const { data } = await api.post("/auth/user/emailpass", anna)
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: ["en-US", DE].map((locale_code) => ({
          locale_code,
        })),
      })

      events = []
      container
        .resolve(Modules.EVENT_BUS)
        .subscribe(EntryEvents.DELETED, record as never, subscriber)
    })

    afterEach(() => {
      jest.restoreAllMocks()
      getContainer()
        .resolve(Modules.EVENT_BUS)
        .unsubscribe(EntryEvents.DELETED, record as never, subscriber)
    })

    it("goes with it, with its history, translations and images", async () => {
      const [shirt] = await addProducts("Shirt")
      const image = "sfimage_linen"
      await dbConnection.raw(
        `insert into storefront_studio_image
           (id, file_id, url, name, type, size, width, height, alt)
         values (?, 'linen', 'https://example.com/linen.png', 'linen.png', 'image/png', 1, 1, 1, '')`,
        [image]
      )
      const { id, draft } = await create(shirt)
      const { saved_at: _at, saved_by: _by, ...content } = draft
      const hero = (heading: string) => ({
        type: "hero",
        fields: { heading, image },
        translations: { [DE]: { heading: { value: `${heading} (de)` } } },
      })
      await publish(
        await change(`/${id}`, { ...content, blocks: [hero("Care")] })
      )
      // Live, with a draft that is not published and a block of its own.
      await change(`/${id}`, {
        ...content,
        revision: 2,
        blocks: [hero("Newer")],
      })
      const before = await everything()
      for (const [table, stored] of Object.entries(before)) {
        expect({ table, isEmpty: stored.length === 0 }).toEqual({
          table,
          isEmpty: false,
        })
      }

      // As the admin does it.
      await api.delete(`/admin/products/${shirt}`, admin)

      await until(() => events.length > 0)
      expect(await everything()).toEqual(NOTHING)
      expect(events).toEqual([
        {
          id,
          type: "product",
          product_id: shirt,
          collection_id: null,
          category_id: null,
          slug: null,
          locales: [],
        },
      ])
      // Nothing uses the image any more.
      const { data } = await api.delete(
        `/admin/content/images/${image}`,
        admin
      )
      expect(data.deleted).toBe(true)
      expect((await tryToCreate(shirt)).status).toBe(404)
    })

    it("goes for several at once, and no other one does", async () => {
      const [shirt, cap, plain, belt] = await addProducts(
        "Shirt",
        "Cap",
        "Plain",
        "Belt"
      )
      await publish(await create(shirt))
      await create(cap)
      const kept = await publish(await create(belt))
      const page = await change("", {
        type: "page",
        title: "About",
        slug: "about",
      })

      // One of them has no description.
      await deleteProducts(shirt, plain, cap)

      await until(() => events.length === 2)
      expect(events.map(({ product_id }) => product_id).sort()).toEqual(
        [shirt, cap].sort()
      )
      const left = await rows("storefront_studio_entry")
      expect(left.map(({ id }) => id).sort()).toEqual([kept.id, page.id].sort())
      const { data } = await api.get(`${ENTRIES}/${kept.id}`, admin)
      expect(data.entry).toEqual(kept)
    })

    it("does not stop the others when one fails", async () => {
      const [shirt, cap, belt] = await addProducts("Shirt", "Cap", "Belt")
      const entry = await publish(await create(shirt))
      await publish(await create(cap))
      await publish(await create(belt))
      const [{ id: rowId }] = (
        await rows("storefront_studio_product_description")
      ).filter(({ entry_id }) => entry_id === entry.id)
      const textsOf = async () =>
        (await medusa().listTranslations({ reference_id: rowId })).map(
          ({ translations }) => translations
        )
      const texts = await textsOf()
      expect(texts).toHaveLength(1)

      // Medusa does not delete the texts of the first one.
      const remove = medusa().deleteTranslations.bind(medusa())
      const [stored] = await medusa().listTranslations({ reference_id: rowId })
      let failures = 0
      jest
        .spyOn(medusa(), "deleteTranslations")
        .mockImplementation(async (ids: any, ...rest: any[]) => {
          if ([ids].flat().includes(stored.id)) {
            failures++
            throw new Error("Medusa is down")
          }
          return await (remove as any)(ids, ...rest)
        })
      await deleteProducts(shirt, cap, belt)

      // They are deleted in any order.
      await until(() => failures === 1 && events.length === 2)
      await untilDescribed(shirt)
      expect(await textsOf()).toEqual(texts)
      expect(await rows("storefront_studio_entry_version")).toHaveLength(2)

      // It can be done again by hand.
      jest.restoreAllMocks()
      const run = async () =>
        (
          await storefrontStudioDeleteProductDescriptionWorkflow(
            getContainer()
          ).run({ input: { product_id: shirt } })
        ).result.deleted
      expect(await run()).toMatchObject({ id: entry.id, product_id: shirt })
      expect(await everything()).toEqual(NOTHING)
      expect(await run()).toBeNull()
      await until(() => events.length === 3)
    })

    it("stays when the delete is undone, or the product is there again", async () => {
      const [shirt, cap] = await addProducts("Shirt", "Cap")
      const entry = await publish(await create(shirt))
      await create(cap)
      const before = (await everything()).storefront_studio_entry_version.filter(
        ({ entry_id }) => entry_id === entry.id
      )

      await expect(
        failingDeleteWorkflow(getContainer()).run({ input: { ids: [shirt] } })
      ).rejects.toMatchObject({ message: "A later step" })
      expect((await products().retrieveProduct(shirt)).title).toBe("Shirt")
      // An event that comes late.
      await getContainer()
        .resolve(Modules.EVENT_BUS)
        .emit({ name: "product.deleted", data: { id: shirt } })
      // The events before this one have been handled then.
      await deleteProducts(cap)

      await untilDescribed(shirt)
      await until(() => events.length > 0)
      expect(events).toMatchObject([{ product_id: cap }])
      expect(await rows("storefront_studio_entry_version")).toEqual(before)
      expect(await create(shirt)).toEqual(entry)
    })

    it("stays when the product is restored while the delete waits", async () => {
      const [shirt] = await addProducts("Shirt")
      const entry = await publish(await create(shirt))
      const before = await everything()
      // Without the event, so that only the run below is about it.
      await products().softDeleteProducts([shirt])
      const holder = await dbConnection.transaction()
      await holder.raw(
        "select id from storefront_studio_entry where id = ? for update",
        [entry.id]
      )

      // It has seen that the product is gone, and waits for the entry.
      const deleting = storefrontStudioDeleteProductDescriptionWorkflow(
        getContainer()
      ).run({ input: { product_id: shirt } })
      await untilOneWaits()
      await products().restoreProducts([shirt])
      await holder.commit()

      expect((await deleting).result.deleted).toBeNull()
      expect(await everything()).toEqual(before)
      expect(await create(shirt)).toEqual(entry)
    })

    describe("a create at the same moment", () => {
      it("is refused when the product goes before it is stored", async () => {
        const [shirt, cap] = await addProducts("Shirt", "Cap")
        await create(cap)
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select pg_advisory_xact_lock(hashtextextended(?, 0))",
          [`storefront_studio_record:product:${shirt}`]
        )

        // It has read the product, and waits for the lock.
        const creating = tryToCreate(shirt)
        await untilOneWaits()
        await deleteProducts(shirt, cap)
        // Nobody looks for the description of the first one again after this.
        await untilDescribed()
        await holder.commit()

        const { status, data } = await creating
        expect({ status, type: data.type }).toEqual({
          status: 404,
          type: "not_found",
        })
        expect(await everything()).toEqual(NOTHING)
      })

      it("leaves nothing behind, whichever is first", async () => {
        const ids = await addProducts(
          ...Array.from({ length: 12 }, (_, index) => `Product ${index}`)
        )

        const [answers] = await Promise.all([
          Promise.all(ids.map(tryToCreate)),
          deleteProducts(...ids),
        ])

        for (const { status } of answers) {
          expect([200, 404]).toContain(status)
        }
        await untilDescribed()
        expect(await everything()).toEqual(NOTHING)
      })
    })
  },
})
