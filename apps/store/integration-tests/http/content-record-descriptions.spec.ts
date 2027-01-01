/** The content of collections and categories: entries that describe a record. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import {
  EntryEvents,
  ImageEvents,
  storefrontStudioCreateEntryWorkflow,
  type CreateEntryWorkflowInput,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"
const FR = "fr-FR"
const EVENTS = [...Object.values(EntryEvents), ImageEvents.UPDATED]
/** A GIF of one pixel. */
const GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
)

const failStep = createStep(
  "test-fail-record",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingCreateWorkflow = createWorkflow(
  "failing-create-record",
  function (input: CreateEntryWorkflowInput) {
    const created = storefrontStudioCreateEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(created)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    let events: { name: string; data: Row }[]

    const products = () => getContainer().resolve(Modules.PRODUCT)
    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string): Promise<Row> =>
      await api.get(path, admin).catch(({ response }) => response)
    const post = async (path: string, body: object = {}): Promise<Row> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    /** The answer to a change that has to succeed. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data
    }
    /** The path and the code of each error. */
    const problems = ({ status, data }: Row): string[] => {
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_content",
      })
      return data.errors.map(({ path, code }: Row) => `${path} ${code}`)
    }

    const rich = (...paragraphs: string[]) =>
      JSON.stringify({
        type: "doc",
        content: paragraphs.map((text) => ({
          type: "paragraph",
          content: [{ type: "text", text }],
        })),
      })
    const hero = (heading: string, fields: object = {}) => ({
      type: "hero",
      fields: { heading, ...fields },
    })
    const rows = async (table: string): Promise<Row[]> =>
      (await dbConnection.raw("select * from ?? order by id", [table])).rows

    const until = async (isDone: () => boolean) => {
      for (let tries = 0; tries < 100 && !isDone(); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }
    const record = async ({ name, data }: { name: string; data: Row }) => {
      events.push({ name, data })
    }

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
      for (const name of EVENTS) {
        container
          .resolve(Modules.EVENT_BUS)
          .subscribe(name, record, { subscriberId: `test-${name}` })
      }
    })

    afterEach(() => {
      for (const name of EVENTS) {
        getContainer()
          .resolve(Modules.EVENT_BUS)
          .unsubscribe(name, record, { subscriberId: `test-${name}` })
      }
    })

    const addCollection = async (title: string): Promise<string> =>
      (await products().createProductCollections([{ title }]))[0].id
    const addCategory = async (
      name: string,
      description?: string
    ): Promise<string> =>
      (await products().createProductCategories([{ name, description }]))[0].id

    it("of a category starts from Medusa's text, in the store's languages", async () => {
      const category = await addCategory("Shirts", "All shirts.\n\nOf linen.")
      // French is not a language of the store.
      for (const [locale_code, description] of [
        [DE, "Alle Hemden."],
        [FR, "Toutes."],
      ]) {
        await medusa().createTranslations({
          reference: "product_category",
          reference_id: category,
          locale_code,
          translations: { name: "Not used", description },
        })
      }

      const { entry, warnings } = await change("", {
        type: "category",
        category_id: category,
      })

      const original = rich("All shirts.", "Of linen.")
      expect(warnings).toEqual([])
      expect(entry).toMatchObject({
        type: "category",
        product_id: null,
        collection_id: null,
        category_id: category,
        status: "draft",
        draft: {
          title: "",
          slug: "",
          sales_channel_ids: null,
          fields: { description: original },
          blocks: [],
        },
      })
      expect(entry.draft.translations).toEqual({
        [DE]: {
          is_enabled: true,
          slug: "",
          fields: { description: { value: rich("Alle Hemden."), original } },
        },
      })
      // One that is hidden, as this one is, can be described too.
      expect(await products().retrieveProductCategory(category)).toMatchObject({
        is_active: false,
        description: "All shirts.\n\nOf linen.",
      })
    })

    it("of a collection starts empty, as Medusa has no text of it", async () => {
      const collection = await addCollection("Summer")
      await medusa().createTranslations({
        reference: "product_collection",
        reference_id: collection,
        locale_code: DE,
        translations: { title: "Sommer" },
      })

      const { entry } = await change("", {
        type: "collection",
        collection_id: collection,
      })

      expect(entry).toMatchObject({
        type: "collection",
        product_id: null,
        collection_id: collection,
        category_id: null,
        draft: { fields: { description: "" }, blocks: [] },
      })
      expect(entry.draft.translations).toEqual({})
    })

    describe.each(["collection", "category"] as const)("of a %s", (type) => {
      const key = `${type}_id`
      const other = type === "collection" ? "category" : "collection"
      const table = `storefront_studio_${type}_content`
      let id: string
      const create = async (): Promise<Row> =>
        (await change("", { type, [key]: id })).entry
      const save = async ({ id, draft }: Row, changes: object) => {
        const { saved_at: _at, saved_by: _by, ...content } = draft
        return (await change(`/${id}`, { ...content, ...changes })).entry
      }

      beforeEach(async () => {
        id =
          type === "collection"
            ? await addCollection("Summer")
            : await addCategory("Shirts")
      })

      it("is there once, also when eight are created at once", async () => {
        const answers = await Promise.all(
          Array.from({ length: 8 }, () => post("", { type, [key]: id }))
        )

        expect(answers.map(({ status }) => status)).toEqual(Array(8).fill(200))
        expect(new Set(answers.map(({ data }) => data.entry.id)).size).toBe(1)
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { type, record_id: id },
        ])
      })

      it("is refused without the record, and with that of another type", async () => {
        expect(problems(await post("", { type }))).toEqual([`${key} required`])
        expect(
          problems(
            await post("", {
              type,
              [key]: id,
              [`${other}_id`]: "nope",
              product_id: "prod_1",
              fields: {},
            })
          ).sort()
        ).toEqual([
          `${other}_id unknown_field`,
          "fields unknown_field",
          "product_id unknown_field",
        ])
        expect(problems(await post("", { type: "page", [key]: id }))).toEqual([
          `${key} unknown_field`,
        ])
        await (type === "collection"
          ? products().softDeleteProductCollections([id])
          : products().softDeleteProductCategories([id]))
        for (const gone of [id, "nope", "\u0000", ""]) {
          const { status, data } = await post("", { type, [key]: gone })
          expect({ gone, status, type: data.type }).toEqual({
            gone,
            status: 404,
            type: "not_found",
          })
        }
        expect(await rows("storefront_studio_entry")).toEqual([])
      })

      it("is undone when a later step fails, unless it was there", async () => {
        const fail = async () =>
          await expect(
            failingCreateWorkflow(getContainer()).run({
              input: { type, [key]: id, user_id: null },
            })
          ).rejects.toMatchObject({ message: "A later step" })

        await fail()
        expect(await rows("storefront_studio_entry")).toEqual([])
        await create()
        await fail()
        expect(await rows("storefront_studio_entry")).toHaveLength(1)
      })

      it("has no title, address or channels, and no copy", async () => {
        const entry = await create()
        const { saved_at: _at, saved_by: _by, ...draft } = entry.draft

        expect(
          problems(
            await post(`/${entry.id}`, {
              ...draft,
              title: "Mine",
              slug: "mine",
              sales_channel_ids: [],
            })
          )
        ).toEqual([
          `title belongs_to_${type}`,
          `slug belongs_to_${type}`,
          `sales_channel_ids belongs_to_${type}`,
        ])
        const copied = await post(`/${entry.id}/duplicate`)
        expect(copied.status).toBe(400)
        expect(copied.data.message).toContain(type)
      })

      it("is published without a text, changed, unpublished and deleted", async () => {
        const entry = await create()
        const ids = {
          product_id: null,
          collection_id: null,
          category_id: null,
          [key]: id,
        }
        const live = await save(entry, {
          fields: { description: "" },
          blocks: [hero("Sale")],
        })
        await change(`/${entry.id}/publish`, { revision: live.draft.revision })
        expect(await rows(table)).toMatchObject([
          { entry_id: entry.id, description: "" },
        ])

        const next = await save(live, {
          fields: { description: rich("New") },
          translations: {
            [DE]: { fields: { description: { value: rich("Neu") } } },
          },
        })
        const { entry: published } = await change(`/${entry.id}/publish`, {
          revision: next.draft.revision,
        })
        expect(published).toMatchObject({
          ...ids,
          status: "published",
          live: { title: "", slug: "" },
        })
        const [row] = await rows(table)
        expect(row.description).toBe(rich("New"))
        expect(
          await medusa().listTranslations({ reference_id: row.id })
        ).toMatchObject([
          { locale_code: DE, translations: { description: rich("Neu") } },
        ])

        await change(`/${entry.id}/unpublish`)
        expect(await rows(table)).toEqual([])
        const removed = await api.delete(`${ENTRIES}/${entry.id}`, admin)
        expect(removed.status).toBe(200)
        expect(await rows("storefront_studio_entry")).toEqual([])

        await until(() => events.length === 4)
        expect(events.map(({ name }) => name)).toEqual([
          EntryEvents.PUBLISHED,
          EntryEvents.PUBLISHED,
          EntryEvents.UNPUBLISHED,
          EntryEvents.DELETED,
        ])
        for (const { data } of events) {
          expect(data).toEqual({
            id: entry.id,
            type,
            ...ids,
            slug: null,
            locales: expect.any(Array),
          })
        }
      })

      it("is named by its record where an image of it is in use", async () => {
        const form = new FormData()
        form.append("file", new Blob([GIF], { type: "image/gif" }), "a.gif")
        const { data } = await api.post("/admin/content/images", form, admin)
        const image = data.image.id
        const entry = await create()
        await save(entry, { blocks: [hero("Sale", { image })] })

        const { data: found } = await get(`/admin/content/images/${image}`)

        expect(found.image.used_in).toEqual([
          {
            id: entry.id,
            type,
            product_id: null,
            collection_id: null,
            category_id: null,
            [key]: id,
            title: type === "collection" ? "Summer" : "Shirts",
            placements: [],
          },
        ])
      })

      it("is in no list of pages, and at no address", async () => {
        const entry = await create()
        await change(`/${entry.id}/publish`, { revision: 1 })

        const { data } = await get(`${ENTRIES}?type=page`)
        expect(data.entries).toEqual([])
        expect((await get(`${ENTRIES}?type=${type}`)).data).toMatchObject({
          count: 1,
          entries: [{ id: entry.id, [key]: id }],
        })
      })
    })
  },
})
