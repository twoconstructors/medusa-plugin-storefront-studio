/** The rich description of a product: an entry of the type `product`. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  EntryEvents,
  ImageEvents,
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"
import { rowsOf } from "../rows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"
const FR = "fr-FR"
const EVENTS = [...Object.values(EntryEvents), ImageEvents.UPDATED]

const failStep = createStep(
  "test-fail-description",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingCreateWorkflow = createWorkflow(
  "failing-create-description",
  function (input: { type: string; product_id: string; user_id: null }) {
    const created = storefrontStudioCreateEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(created)
  }
)

/** What someone else does between the creation and the step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined
const meanwhileStep = createStep("test-meanwhile", async () => {
  await meanwhile()
  return new StepResponse(null)
})

const failingLaterWorkflow = createWorkflow(
  "failing-later-description",
  function (input: { type: string; product_id: string; user_id: null }) {
    const created = storefrontStudioCreateEntryWorkflow.runAsStep({ input })
    meanwhileStep()
    failStep()
    return new WorkflowResponse(created)
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-description",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

const failingUnpublishWorkflow = createWorkflow(
  "failing-unpublish-description",
  function (input: { id: string }) {
    const unpublished = storefrontStudioUnpublishEntryWorkflow.runAsStep({
      input,
    })
    failStep()
    return new WorkflowResponse(unpublished)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config
    /** A product with a description of two paragraphs, in three languages. */
    let shirt: string
    let events: { name: string; data: Row }[]

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    const products = () => getContainer().resolve(Modules.PRODUCT)
    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string): Promise<Row> =>
      await api
        .get(`${ENTRIES}${path}`, admin)
        .catch(({ response }) => response)
    const post = async (path: string, body: object = {}): Promise<Row> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    const remove = async (path: string): Promise<Row> =>
      await api
        .delete(`${ENTRIES}${path}`, admin)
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
    const create = async (product_id = shirt): Promise<Row> =>
      (await change("", { type: "product", product_id })).entry
    /** As the editor sends the whole draft, with a few changes. */
    const save = async ({ id, draft }: Row, changes: object = {}) => {
      const {
        saved_at: _at,
        saved_by: _by,
        ...content
      } = draft
      return (await change(`/${id}`, { ...content, ...changes })).entry
    }
    const publish = async (id: string, revision = 1): Promise<Row> =>
      (await change(`/${id}/publish`, { revision })).entry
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
    /** What is live, and what Medusa has of it, without when it was written. */
    const everything = async () => {
      const tables = [
        "storefront_studio_entry",
        "storefront_studio_entry_locale",
        "storefront_studio_entry_version",
        "storefront_studio_hero",
        "storefront_studio_product_description",
      ]
      const found = await Promise.all(
        tables.map(async (table) => [
          table,
          (await rows(table)).map(({ updated_at: _updated, ...row }) => row),
        ])
      )
      return { ...Object.fromEntries(found), texts: await texts() }
    }
    /** Medusa's translations of the plugin's rows, without empty ones. */
    const texts = async (): Promise<string[]> =>
      (await rows("translation"))
        .filter(({ reference }) => reference.startsWith("storefront_studio_"))
        .flatMap(({ reference_id, locale_code, translations }) =>
          Object.entries(translations)
            .filter(([, text]) => text !== "")
            .map(([name, text]) =>
              [reference_id, locale_code, name, text].join(" ")
            )
        )
        .sort()

    const translate = async (
      reference_id: string,
      locale_code: string,
      description: string
    ) =>
      await medusa().createTranslations({
        reference: "product",
        reference_id,
        locale_code,
        translations: { description },
      })
    const setLanguages = async (...codes: string[]) => {
      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    }

    const until = async (isDone: () => boolean) => {
      for (let tries = 0; tries < 100 && !isDone(); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }
    /** The events up to that of a page published now, without it. */
    const eventsSoFar = async () => {
      const { entry } = await change("", {
        type: "page",
        title: "Marker",
        slug: "marker",
      })
      await publish(entry.id)
      const isMarker = ({ data }: { data: Row }) => data.id === entry.id
      await until(() => events.some(isMarker))
      return events.filter((event) => !isMarker(event))
    }
    const record = async ({ name, data }: { name: string; data: Row }) => {
      events.push({ name, data })
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } })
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

      // French was removed from the store, but Medusa still has its texts.
      await setLanguages("en-US", DE)
      const [made] = await products().createProducts([
        {
          title: "Shirt",
          handle: "shirt",
          status: "published",
          description: "Soft linen.\n\nMade in Riga.",
        },
      ])
      shirt = made.id
      await translate(shirt, DE, "Weiches Leinen.\n\nAus Riga.")
      await translate(shirt, FR, "Lin doux.")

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

    describe("creating one", () => {
      it("starts from Medusa's text, in the languages of the store", async () => {
        const { status, data } = await post("", {
          type: "product",
          product_id: shirt,
        })

        expect(status).toBe(200)
        const original = rich("Soft linen.", "Made in Riga.")
        expect(data).toEqual({
          entry: {
            id: expect.stringMatching(/^sfentry_/),
            type: "product",
            product_id: shirt,
            collection_id: null,
            category_id: null,
            status: "draft",
            created_at: expect.any(String),
            published_at: null,
            ends_at: null,
            end_refusal: null,
            scheduled: null,
            live: null,
            placements: [],
            medusa_edits: [],
            old_addresses: [],
            draft: {
              revision: 1,
              title: "",
              slug: "",
              sales_channel_ids: null,
              fields: { description: original },
              translations: {
                [DE]: {
                  is_enabled: true,
                  slug: "",
                  fields: {
                    description: {
                      value: rich("Weiches Leinen.", "Aus Riga."),
                      original,
                    },
                  },
                },
              },
              blocks: [],
              saved_at: expect.any(String),
              saved_by: { id: expect.any(String), name: "anna@example.com" },
            },
          },
          warnings: [],
        })
        expect((await get(`/${data.entry.id}`)).data).toEqual({
          entry: data.entry,
        })
        // Medusa's own text stays as it is.
        expect((await products().retrieveProduct(shirt)).description).toBe(
          "Soft linen.\n\nMade in Riga."
        )
      })

      it("starts empty for a product without a text", async () => {
        const made = await products().createProducts([
          { title: "None" },
          { title: "Empty", description: "" },
          { title: "Spaces", description: " \n\n " },
        ])

        for (const { id } of made) {
          const { draft } = await create(id)
          expect(draft).toMatchObject({
            fields: { description: "" },
            translations: {},
          })
        }
      })

      it("leaves out Medusa's text in the language of the original", async () => {
        await translate(shirt, "en-US", "Not used.")

        expect(Object.keys((await create()).draft.translations)).toEqual([DE])
      })

      it("leaves out a language whose code a draft cannot have", async () => {
        // Medusa takes any text as a code.
        await setLanguages("en-US", DE, "de_formal")
        await translate(shirt, "de_formal", "Not used.")

        expect(Object.keys((await create()).draft.translations)).toEqual([DE])
      })

      it("returns the one that is there", async () => {
        const first = await create()
        const saved = await save(first, {
          fields: { description: rich("Mine") },
        })
        await products().updateProducts(shirt, { description: "Newer." })

        expect(await create()).toEqual(saved)
        const live = await publish(first.id, 2)
        expect(await create()).toEqual(live)
        expect(await rows("storefront_studio_entry")).toHaveLength(1)
      })

      it("makes one when eight are created at once", async () => {
        const answers = await Promise.all(
          Array.from({ length: 8 }, () =>
            post("", { type: "product", product_id: shirt })
          )
        )

        expect(answers.map(({ status }) => status)).toEqual(
          Array(8).fill(200)
        )
        const [{ data }] = answers
        for (const answer of answers) {
          expect(answer.data).toEqual(data)
        }
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { id: data.entry.id, type: "product", record_id: shirt },
        ])
        expect(await rows("storefront_studio_entry_version")).toHaveLength(1)
      })

      it("has a lock that also holds for another server", async () => {
        const lock = `storefront_studio_record:product:${shirt}`
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select pg_advisory_xact_lock(hashtextextended(?, 0))",
          [lock]
        )
        let isDone = false
        const created = create().finally(() => (isDone = true))
        let waiting = 0
        for (let tries = 0; waiting === 0 && tries < 100; tries++) {
          await new Promise((resolve) => setTimeout(resolve, 50))
          const { rows } = await dbConnection.raw(
            `select count(*)::int as count from pg_stat_activity
             where datname = current_database() and wait_event_type = 'Lock'`
          )
          waiting = rows[0].count
        }
        // As another server would, while this one waits.
        await holder.raw(
          "insert into storefront_studio_entry (id, type, record_id) values ('sfentry_other', 'product', ?)",
          [shirt]
        )
        await holder.raw(
          `insert into storefront_studio_entry_version
             (id, entry_id, status, revision, title, slug, entry_ids, block_ids, content)
           values ('sfver_other', 'sfentry_other', 'draft', 1, '', '', '{}', '{}', ?)`,
          [JSON.stringify({ title: "", slug: "", fields: {}, blocks: [] })]
        )
        expect({ waiting, isDone }).toEqual({ waiting: 1, isDone: false })
        await holder.commit()

        expect((await created).id).toBe("sfentry_other")
        expect(await rows("storefront_studio_entry")).toHaveLength(1)
      })

      it("is refused by the database when there is one already", async () => {
        await create()

        await expect(
          dbConnection.raw(
            "insert into storefront_studio_entry (id, type, record_id) values ('second', 'product', ?)",
            [shirt]
          )
        ).rejects.toThrow(/IDX_storefront_studio_entry_type_record_id_unique/)
      })

      it("answers 404 for a product that there is not", async () => {
        const [{ id: deleted }] = await products().createProducts([
          { title: "Gone", description: "Gone" },
        ])
        await products().softDeleteProducts([deleted])

        // PostgreSQL cannot take the second one.
        for (const product_id of ["prod_nope", "\u0000", "", deleted]) {
          const { status, data } = await post("", {
            type: "product",
            product_id,
          })
          expect({ product_id, status, type: data.type }).toEqual({
            product_id,
            status: 404,
            type: "not_found",
          })
        }
        expect(await rows("storefront_studio_entry")).toEqual([])
      })

      it("refuses any other content, and a product for another type", async () => {
        expect(problems(await post("", { type: "product" }))).toEqual([
          "product_id required",
        ])
        expect(
          problems(
            await post("", {
              type: "product",
              product_id: shirt,
              collection_id: null,
              category_id: null,
              title: "Shirt",
              fields: {},
            })
          )
        ).toEqual(["title unknown_field", "fields unknown_field"])
        expect(
          problems(
            await post("", { type: "page", product_id: shirt, slug: "Nope" })
          )
        ).toEqual(["product_id unknown_field", "slug invalid_slug"])
        expect(
          (await post("", { type: "product", product_id: 1 })).status
        ).toBe(400)
        // As every other entry has it.
        await change("", { type: "page", product_id: null })
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { type: "page", record_id: null },
        ])
      })

      it("is undone when a later step fails, unless it was there", async () => {
        const fail = async () =>
          await expect(
            failingCreateWorkflow(getContainer()).run({
              input: { type: "product", product_id: shirt, user_id: null },
            })
          ).rejects.toMatchObject({ message: "A later step" })

        await fail()
        expect(await rows("storefront_studio_entry")).toEqual([])
        expect(await rows("storefront_studio_entry_version")).toEqual([])

        const entry = await create()
        await fail()
        expect((await get(`/${entry.id}`)).data).toEqual({ entry })
      })

      it("is not undone when someone else has changed it since", async () => {
        /** The product's entry after a create that failed later. */
        const failAfter = async (
          product_id: string,
          change: (entry: Row) => Promise<unknown>
        ): Promise<Row> => {
          meanwhile = async () => await change(await create(product_id))
          await expect(
            failingLaterWorkflow(getContainer()).run({
              input: { type: "product", product_id, user_id: null },
            })
          ).rejects.toMatchObject({ message: "A later step" })
          return (await get(`?type=product`)).data.entries.filter(
            (entry: Row) => entry.product_id === product_id
          )
        }
        const [cap, scarf, belt] = await products().createProducts(
          ["Cap", "Scarf", "Belt"].map((title) => ({
            title,
            description: "Warm.",
          }))
        )

        // They only got the same one, and a new one is as good.
        expect(await failAfter(shirt, async () => undefined)).toEqual([])

        const mine = { fields: { description: rich("Mine") } }
        expect(
          await failAfter(cap.id, async (entry) => await save(entry, mine))
        ).toMatchObject([{ status: "draft" }])
        expect((await create(cap.id)).draft).toMatchObject({
          revision: 2,
          ...mine,
        })

        expect(
          await failAfter(scarf.id, async ({ id }) => await publish(id))
        ).toMatchObject([{ status: "published" }])

        // Offline again, but with a history.
        expect(
          await failAfter(belt.id, async ({ id }) => {
            await publish(id)
            await change(`/${id}/unpublish`)
          })
        ).toMatchObject([{ status: "draft" }])
      })
    })

    describe("a change of the draft", () => {
      it("is saved, and refused with a title, an address or channels", async () => {
        const entry = await create()
        const { saved_at: _at, saved_by: _by, ...draft } = entry.draft
        const german = draft.translations[DE]

        expect(
          problems(
            await post(`/${entry.id}`, {
              ...draft,
              title: "Shirt",
              slug: "shirt",
              sales_channel_ids: [],
              translations: {
                [DE]: { ...german, slug: "hemd", title: { value: "Hemd" } },
              },
            })
          )
        ).toEqual([
          "title belongs_to_product",
          "slug belongs_to_product",
          "sales_channel_ids belongs_to_product",
          `translations.${DE}.title belongs_to_product`,
          `translations.${DE}.slug belongs_to_product`,
        ])
        expect(
          problems(
            await post(`/${entry.id}`, { ...draft, product_id: "prod_other" })
          )
        ).toEqual(["product_id unknown_field"])
        expect((await get(`/${entry.id}`)).data).toEqual({ entry })

        const saved = await save(entry, {
          fields: { description: rich("Better") },
          blocks: [hero("Care")],
        })
        expect(saved).toMatchObject({
          product_id: shirt,
          collection_id: null,
          category_id: null,
          draft: {
            revision: 2,
            fields: { description: rich("Better") },
            blocks: [{ type: "hero", fields: { heading: "Care" } }],
          },
        })
        expect(
          (await post(`/${entry.id}`, { ...draft, revision: 1 })).status
        ).toBe(409)
      })

      it("can restore a version", async () => {
        const entry = await create()
        await publish(entry.id)
        await save(entry, { fields: { description: rich("Newer") } })

        const { entry: restored, warnings } = await change(
          `/${entry.id}/versions/1/restore`,
          { revision: 2 }
        )

        expect(warnings).toEqual([])
        expect(restored).toMatchObject({
          product_id: shirt,
          collection_id: null,
          category_id: null,
          status: "changed",
          draft: {
            revision: 3,
            title: "",
            slug: "",
            fields: entry.draft.fields,
            translations: entry.draft.translations,
          },
        })
      })

      it("cannot be a copy", async () => {
        const { id } = await create()

        const { status, data } = await post(`/${id}/duplicate`)

        expect({ status, type: data.type }).toEqual({
          status: 400,
          type: "not_allowed",
        })
        expect(await rows("storefront_studio_entry")).toHaveLength(1)
      })
    })

    describe("publishing", () => {
      it("makes it live, without a title, an address and channels", async () => {
        const { id, draft } = await save(await create(), {
          blocks: [hero("Care")],
        })

        const live = await publish(id, 2)

        expect(live).toMatchObject({
          product_id: shirt,
          collection_id: null,
          category_id: null,
          status: "published",
          published_at: expect.any(String),
          live: { title: "", slug: "" },
        })
        expect((await get(`/${id}`)).data.entry).toEqual(live)
        expect(await rows("storefront_studio_entry")).toMatchObject([
          {
            title: "",
            slug: null,
            record_id: shirt,
            all_channels: true,
            published_at: new Date(live.published_at),
          },
        ])
        const [row] = await rows("storefront_studio_product_description")
        expect(row).toMatchObject({
          id: expect.stringMatching(/^sfproduct_/),
          entry_id: id,
          description: draft.fields.description,
        })
        expect(await rows("storefront_studio_entry_locale")).toMatchObject([
          { locale: DE, slug: null, is_enabled: true },
        ])
        expect(await texts()).toEqual([
          `${row.id} ${DE} description ${rich("Weiches Leinen.", "Aus Riga.")}`,
        ])

        // The same row a second time.
        await publish(id, 2)
        expect(await rows("storefront_studio_product_description")).toEqual([
          { ...row, updated_at: expect.any(Date) },
        ])
        const event = {
          name: EntryEvents.PUBLISHED,
          data: {
            id,
            type: "product",
            product_id: shirt,
            collection_id: null,
            category_id: null,
            slug: null,
            locales: [],
          },
        }
        expect(await eventsSoFar()).toEqual([event, event])
      })

      it("needs a description", async () => {
        const [{ id: plain }] = await products().createProducts([
          { title: "Plain" },
        ])
        const { id } = await create(plain)

        expect(problems(await post(`/${id}/publish`, { revision: 1 }))).toEqual(
          ["fields.description required"]
        )
        expect((await get(`/${id}`)).data.entry.status).toBe("draft")
        expect(await rows("storefront_studio_product_description")).toEqual([])
      })

      it("works for two products, which have no address to share", async () => {
        const [{ id: cap }] = await products().createProducts([
          { title: "Cap", description: "Warm." },
        ])

        await publish((await create()).id)
        const { entry, warnings } = await change("", {
          type: "product",
          product_id: cap,
        })

        expect(warnings).toEqual([])
        await publish(entry.id)
      })

      it("does not mind a title that someone gave it in Medusa", async () => {
        const { id } = await create()
        await publish(id)
        await medusa().createTranslations({
          reference: "storefront_studio_entry",
          reference_id: id,
          locale_code: DE,
          translations: { title: "Hemd" },
        })

        // No draft could have it, so nobody could settle such an edit.
        expect((await get(`/${id}`)).data.entry.medusa_edits).toEqual([])
        await publish(id)

        await change(`/${id}/unpublish`)
        expect(await texts()).toEqual([])
      })

      it("refuses to overwrite a text that was edited in Medusa", async () => {
        const { id } = await create()
        await publish(id)
        const [row] = await rows("storefront_studio_product_description")
        const [stored] = await medusa().listTranslations({
          reference_id: row.id,
        })
        await medusa().updateTranslations({
          id: stored.id,
          translations: { description: rich("Anders") },
        })

        expect(problems(await post(`/${id}/publish`, { revision: 1 }))).toEqual(
          [`translations.${DE}.fields.description changed_in_medusa`]
        )
      })
    })

    describe("a later step that fails", () => {
      const fail = async (run: Promise<unknown>) =>
        await expect(run).rejects.toMatchObject({ message: "A later step" })

      it("takes back the first publish", async () => {
        const { id } = await create()
        const before = await everything()

        await fail(
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision: 1, user_id: null },
          })
        )

        expect(await everything()).toEqual(before)
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "draft",
          live: null,
        })
        expect(await eventsSoFar()).toEqual([])
      })

      it("puts back what was live, with its translations", async () => {
        const entry = await save(await create(), { blocks: [hero("Care")] })
        await publish(entry.id, 2)
        await save(entry, {
          fields: { description: rich("Newer") },
          translations: {
            [DE]: { fields: { description: { value: rich("Neuer") } } },
          },
          blocks: [],
        })
        const before = await everything()

        await fail(
          failingPublishWorkflow(getContainer()).run({
            input: { id: entry.id, revision: 3, user_id: null },
          })
        )
        // The publish removed the Hero, so its row is a new one with the old id.
        expect(await everything()).toEqual(before)

        await fail(
          failingUnpublishWorkflow(getContainer()).run({
            input: { id: entry.id },
          })
        )
        expect(await everything()).toEqual(before)
      })
    })

    it("goes offline, and is deleted for good", async () => {
      const { id } = await create()
      await publish(id)

      const { entry } = await change(`/${id}/unpublish`)
      expect(entry).toMatchObject({
        product_id: shirt,
        collection_id: null,
        category_id: null,
        status: "draft",
        published_at: null,
        live: null,
      })
      expect(await rows("storefront_studio_product_description")).toEqual([])
      expect(await texts()).toEqual([])
      // A second time does nothing, and sends no event.
      await change(`/${id}/unpublish`)

      await publish(id)
      expect((await remove(`/${id}`)).data).toEqual({
        id,
        object: "entry",
        deleted: true,
      })
      for (const table of [
        "storefront_studio_entry",
        "storefront_studio_entry_version",
        "storefront_studio_entry_locale",
        "storefront_studio_entry_translation",
        "storefront_studio_product_description",
      ]) {
        expect({ table, rows: await rows(table) }).toEqual({ table, rows: [] })
      }
      expect(await texts()).toEqual([])

      const data = {
        id,
        type: "product",
        product_id: shirt,
        collection_id: null,
        category_id: null,
        slug: null,
        locales: [],
      }
      expect(await eventsSoFar()).toEqual([
        { name: EntryEvents.PUBLISHED, data },
        { name: EntryEvents.UNPUBLISHED, data },
        { name: EntryEvents.PUBLISHED, data },
        { name: EntryEvents.DELETED, data },
      ])

      // A new one starts from Medusa's text again.
      expect((await create()).id).not.toBe(id)
    })

    it("is named where an image of it is in use", async () => {
      const [{ id: image }] = await rowsOf(service(), "Image").create([
        {
          file_id: "linen.png",
          url: "https://example.com/linen.png",
          name: "linen.png",
          type: "image/png",
          size: 1,
          width: 1,
          height: 1,
          alt: "",
          created_by: null,
        },
      ])
      const { id } = await save(await create(), {
        blocks: [hero("Care", { image })],
      })
      await publish(id, 2)

      const saved = await api.post(
        `/admin/content/images/${image}`,
        { alt: "Linen" },
        admin
      )

      expect(saved.data.image.used_in).toEqual([
        {
          id,
          type: "product",
          product_id: shirt,
          collection_id: null,
          category_id: null,
          title: "Shirt",
          placements: [],
        },
      ])
      const sent = (await eventsSoFar()).filter(
        ({ name }) => name === ImageEvents.UPDATED
      )
      expect(sent.map(({ data }) => data)).toEqual([
        {
          id: image,
          entries: [
            {
              id,
              type: "product",
              product_id: shirt,
              collection_id: null,
              category_id: null,
              slug: null,
              locales: [],
            },
          ],
        },
      ])
    })

    it("is not in the list of pages, nor at an address", async () => {
      const { entry: page } = await change("", {
        type: "page",
        title: "About",
        slug: "about",
      })
      await publish(page.id)
      const { id } = await create()
      await publish(id)
      const listed = async (query: string) => {
        const { data } = await get(query)
        return [
          data.count,
          data.entries.map(({ id, product_id }: Row) => [id, product_id]),
        ]
      }

      expect(await listed("?type=page")).toEqual([1, [[page.id, null]]])
      expect(await listed("?type=product")).toEqual([1, [[id, shirt]]])
      // By `published_at`, because a product has no address when it is live.
      expect(await listed("?type=product&status=published")).toEqual([
        1,
        [[id, shirt]],
      ])

      const visit = async (path: string) =>
        await api
          .get(`/store/content/entries/${path}`, storefront)
          .catch(({ response }) => response)
      expect((await visit("page")).data).toMatchObject({
        count: 1,
        entries: [{ id: page.id }],
      })
      for (const path of ["product", `product/${shirt}`, "product/shirt"]) {
        expect({ path, status: (await visit(path)).status }).toEqual({
          path,
          status: 404,
        })
      }
    })
  },
})
