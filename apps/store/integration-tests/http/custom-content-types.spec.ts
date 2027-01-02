/** Entries of a store's own content type, from a draft to the storefront and back. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  blockTypes,
  type ContentTypeDefinition,
} from "medusa-plugin-storefront-studio/definitions/index"
import {
  fillRegistry,
  storeBlocksNow,
  storeTypesNow,
  type StoreType,
} from "medusa-plugin-storefront-studio/definitions/registry"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const TYPE = "shop_location"
const DE = "de-DE"
const TABLES = ["shop_location", "opening_hours", "testimonial"]

const failStep = createStep(
  "test-fail-custom-type",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)
const failingPublishWorkflow = createWorkflow(
  "failing-publish-custom-type",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)
const failingUnpublishWorkflow = createWorkflow(
  "failing-unpublish-custom-type",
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
    let webshop: string
    let outlet: string
    let ofStore: readonly StoreType[]

    const post = async (path: string, body: object = {}): Promise<Row> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    /** A change that has to succeed. Gives back the entry. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data.entry
    }
    const publish = async (id: string, revision = 1) =>
      await change(`/${id}/publish`, { revision })
    const visit = async (path = `/${TYPE}/riga`): Promise<Row> =>
      await api
        .get(`/store/content/entries${path}`, storefront)
        .catch(({ response }) => response)

    const inGerman = (texts: Record<string, string>) => ({
      [DE]: Object.fromEntries(
        Object.entries(texts).map(([name, value]) => [name, { value }])
      ),
    })
    const days = (name: string, hours: string, german?: string) => ({
      fields: { days: name, hours },
      ...(german && { translations: inGerman({ days: german }) }),
    })
    const riga = (more: Row = {}) => ({
      title: "Riga",
      slug: "riga",
      ...more,
      fields: {
        address: "Brīvības iela 1",
        phone: "+371 20000000",
        opened_on: "2024-02-29",
        summary: "By the canal",
        hours: [
          days("Monday to Friday", "9 to 18", "Montag bis Freitag"),
          days("Saturday", "10 to 15"),
        ],
        ...more.fields,
      },
      translations: {
        [DE]: {
          slug: "riga-laden",
          title: { value: "Riga (Laden)" },
          fields: { summary: { value: "Am Kanal" } },
        },
      },
      blocks: [
        {
          type: "testimonial",
          fields: { quote: "Lovely" },
          translations: inGerman({ quote: "Herrlich" }),
        },
        ...(more.blocks ?? []),
      ],
    })
    const create = async (more: Row = {}) =>
      await change("", { type: TYPE, ...riga(more) })

    /** Every live row of the store, without when it was last written. */
    const everything = async (): Promise<Record<string, Row[]>> =>
      Object.fromEntries(
        await Promise.all(
          TABLES.map(async (table) => [
            table,
            (
              await dbConnection.raw("select * from ?? order by id", [table])
            ).rows.map(({ updated_at: _updated, ...row }: Row) => row),
          ])
        )
      )
    const NOTHING = { shop_location: [], opening_hours: [], testimonial: [] }
    /** How many rows of the store have a text in Medusa's translations. */
    const translated = async (): Promise<string[]> =>
      (
        await dbConnection.raw(
          `select reference, translations from translation
           where reference = any(?) order by reference, reference_id`,
          [TABLES]
        )
      ).rows.flatMap(({ reference, translations }: Row) =>
        Object.entries(translations)
          .filter(([, value]) => value !== "")
          .map(([name, value]) => `${reference}.${name}: ${value}`)
      )

    /** As after a start with these types of the store. */
    const startWith = (...types: StoreType[]) =>
      fillRegistry([...storeBlocksNow()], [], types)
    const changed = (more: Partial<ContentTypeDefinition>): StoreType => ({
      ...ofStore[0],
      definition: { ...ofStore[0].definition, ...more },
    })

    beforeEach(async () => {
      ofStore = storeTypesNow()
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

    afterEach(() => {
      startWith(...ofStore)
    })

    it("is published into the store's tables, and read in two languages", async () => {
      const { id, draft } = await create()
      expect(await everything()).toEqual(NOTHING)
      await publish(id)

      const [weekdays, saturday] = draft.fields.hours
      const live = await everything()
      expect(live).toMatchObject({
        shop_location: [
          {
            id: expect.stringMatching(/^shoploc_/),
            entry_id: id,
            address: "Brīvības iela 1",
            opened_on: "2024-02-29",
          },
        ],
        testimonial: [{ entry_id: id, rank: 0 }],
      })
      expect(live.opening_hours).toHaveLength(2)

      const english = {
        id,
        type: TYPE,
        product_id: null,
        collection_id: null,
        category_id: null,
        locale: null,
        title: "Riga",
        slug: "riga",
        alternates: [
          { locale: "en-US", slug: "riga" },
          { locale: DE, slug: "riga-laden" },
        ],
        published_at: expect.any(String),
        is_homepage: false,
        fields: {
          address: "Brīvības iela 1",
          phone: "+371 20000000",
          photo: null,
          summary: "By the canal",
          opened_on: "2024-02-29",
          hours: [
            {
              id: weekdays.id,
              fields: { days: "Monday to Friday", hours: "9 to 18" },
            },
            { id: saturday.id, fields: { days: "Saturday", hours: "10 to 15" } },
          ],
          seo_title: "",
          seo_description: "",
          seo_image: null,
          hide_from_search: false,
        },
      }
      const { blocks, ...rest } = (await visit()).data.entry
      expect(rest).toEqual(english)
      expect(blocks).toMatchObject([
        { type: "testimonial", fields: { quote: "Lovely" } },
      ])
      // A list has all but the blocks, so also the items.
      expect((await visit(`/${TYPE}`)).data).toEqual({
        entries: [english],
        count: 1,
        offset: 0,
        limit: expect.any(Number),
      })

      const german = {
        title: "Riga (Laden)",
        slug: "riga-laden",
        fields: {
          address: "Brīvības iela 1",
          summary: "Am Kanal",
          hours: [
            { fields: { days: "Montag bis Freitag", hours: "9 to 18" } },
            { fields: { days: "Saturday" } },
          ],
        },
      }
      expect(
        (await visit(`/${TYPE}/riga-laden?locale=${DE}`)).data.entry
      ).toMatchObject({
        ...german,
        blocks: [{ fields: { quote: "Herrlich" } }],
      })
      const { data } = await visit(`/${TYPE}?locale=${DE}`)
      expect(data.entries).toMatchObject([german])
    })

    it("keeps each entry's items apart in a list, in their order", async () => {
      const names = ["one", "two", "three"]
      for (const name of names) {
        const { id } = await change("", {
          type: TYPE,
          title: name,
          slug: name,
          fields: {
            address: name,
            hours: [3, 1, 2].map((day) => days(`${name} ${day}`, "")),
          },
        })
        await publish(id)
      }

      const { entries } = (await visit(`/${TYPE}?limit=2`)).data
      expect(
        entries.map(({ fields }: Row) =>
          fields.hours.map((item: Row) => item.fields.days)
        )
      ).toEqual([
        ["three 3", "three 1", "three 2"],
        ["two 3", "two 1", "two 2"],
      ])
    })

    it("has its own addresses, channels and place in the admin's list", async () => {
      const { id } = await create({ sales_channel_ids: [webshop] })
      await publish(id)
      const page = await change("", { type: "page", title: "Riga", slug: "riga" })
      await publish(page.id)

      // The same address in two types is no clash, and in one it is.
      expect((await visit()).data.entry.id).toBe(id)
      expect((await visit("/page/riga")).data.entry.id).toBe(page.id)
      const second = await create({ title: "Second" })
      const refused = await post(`/${second.id}/publish`, { revision: 1 })
      expect(refused.data.errors).toMatchObject([
        { path: "slug", code: "slug_in_use", used_by: { title: "Riga" } },
        { path: `translations.${DE}.slug`, code: "slug_in_use" },
      ])

      await change(`/${id}`, {
        revision: 1,
        ...riga({ sales_channel_ids: [outlet] }),
      })
      await publish(id, 2)
      expect((await visit()).status).toBe(404)
      expect((await visit(`/${TYPE}`)).data.count).toBe(0)

      const { data } = await api.get(
        `${ENTRIES}?type=${TYPE}&q=riga&status=published`,
        admin
      )
      expect(data.entries).toMatchObject([
        { id, type: TYPE, translation_status: [{ locale: DE, missing: 4, total: 8 }] },
      ])
    })

    it("names what is missing, and is no homepage", async () => {
      const { id } = await create({
        fields: { address: "", hours: [days("", "9 to 18")] },
      })
      const { status, data } = await post(`/${id}/publish`, { revision: 1 })
      expect(status).toBe(400)
      expect(data.errors.map(({ path, code }: Row) => [path, code])).toEqual([
        ["fields.address", "required"],
        [expect.stringMatching(/^fields\.hours\.shophours_\w+\.fields\.days$/), "required"],
      ])

      const whole = await create()
      await publish(whole.id)
      const { response } = await api
        .post(
          "/admin/content/placements",
          { role: "homepage", sales_channel_id: null, entry_id: whole.id },
          admin
        )
        .catch((error) => error)
      expect(response.status).toBe(400)
    })

    it("keeps its row and its items when it is changed, and goes back a version", async () => {
      const { id, draft } = await create()
      await publish(id)
      const before = await everything()
      const [weekdays, saturday] = draft.fields.hours

      await change(`/${id}`, {
        revision: 1,
        ...riga({
          fields: {
            address: "Elsewhere",
            hours: [saturday, days("Sunday", "closed")],
          },
        }),
      })
      await publish(id, 2)
      const after = await everything()
      expect(after.shop_location).toMatchObject([
        { id: before.shop_location[0].id, address: "Elsewhere" },
      ])
      expect(after.opening_hours.map((row) => row.id)).toContain(saturday.id)
      expect(after.opening_hours.map((row) => row.id)).not.toContain(weekdays.id)
      expect(await translated()).not.toContain(
        "opening_hours.days: Montag bis Freitag"
      )

      const restored = await change(`/${id}/versions/1/restore`, {
        revision: 2,
      })
      expect(restored.draft.fields).toMatchObject({
        address: "Brīvības iela 1",
        opened_on: "2024-02-29",
        hours: [weekdays, saturday],
      })
    })

    it("is as before when a later step fails", async () => {
      const { id } = await create()
      await expect(
        failingPublishWorkflow(getContainer()).run({
          input: { id, revision: 1, user_id: null },
        })
      ).rejects.toMatchObject({ message: "A later step" })
      expect(await everything()).toEqual(NOTHING)
      expect(await translated()).toEqual([])

      await publish(id)
      const before = await everything()
      const texts = await translated()
      expect(texts).toEqual([
        "opening_hours.days: Montag bis Freitag",
        "shop_location.summary: Am Kanal",
        "testimonial.quote: Herrlich",
      ])
      await change(`/${id}`, {
        revision: 1,
        ...riga({ fields: { address: "Elsewhere", hours: [] } }),
      })
      for (const failing of [
        () =>
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision: 2, user_id: null },
          }),
        () => failingUnpublishWorkflow(getContainer()).run({ input: { id } }),
      ]) {
        await expect(failing()).rejects.toMatchObject({
          message: "A later step",
        })
        expect(await everything()).toEqual(before)
        expect(await translated()).toEqual(texts)
      }
    })

    it("leaves nothing when it goes offline or is deleted", async () => {
      const { id } = await create()
      await publish(id)
      await change(`/${id}/unpublish`)
      expect(await everything()).toEqual(NOTHING)
      expect(await translated()).toEqual([])

      await publish(id, 1)
      const other = await change("", {
        type: TYPE,
        title: "Other",
        slug: "other",
        fields: { address: "Other" },
      })
      await publish(other.id)
      expect((await api.delete(`${ENTRIES}/${id}`, admin)).status).toBe(200)
      expect(await everything()).toMatchObject({
        ...NOTHING,
        shop_location: [{ entry_id: other.id }],
      })
      expect(await translated()).toEqual([])
    })

    it("is copied with new ids, and another address", async () => {
      const { id, draft } = await create()
      const copy = await change(`/${id}/duplicate`)

      expect(copy).toMatchObject({
        type: TYPE,
        draft: {
          title: "Riga (copy)",
          slug: "riga-copy",
          fields: { ...draft.fields, hours: expect.any(Array) },
        },
      })
      expect(copy.draft.fields.hours[0]).toMatchObject({
        fields: draft.fields.hours[0].fields,
        translations: draft.fields.hours[0].translations,
      })
      expect(copy.draft.fields.hours[0].id).not.toBe(draft.fields.hours[0].id)
    })

    it("keeps an image that its own fields use, and shows its draft", async () => {
      const service = getContainer().resolve<StorefrontStudioService>(
        STOREFRONT_STUDIO_MODULE
      )
      await service.createImage({
        id: "sfimage_shop",
        file_id: "shop",
        url: "https://files.example.com/shop.png",
        name: "shop.png",
        type: "image/png",
        size: 70,
        width: 1,
        height: 1,
        created_by: null,
      })
      const { id } = await create({ fields: { photo: "sfimage_shop" } })
      const { response } = await api
        .delete("/admin/content/images/sfimage_shop", admin)
        .catch((error) => error)
      expect(response.data).toMatchObject({
        code: "image_in_use",
        used_in: [{ id, type: TYPE }],
      })

      const { data } = await api.post(
        `${ENTRIES}/${id}/preview-token`,
        undefined,
        admin
      )
      const preview = await api.get(
        `/store/content/preview/${id}?locale=${DE}`,
        {
          headers: {
            ...storefront.headers,
            "x-storefront-studio-preview-token": data.token,
          },
        }
      )
      expect(preview.data.entry).toMatchObject({
        type: TYPE,
        title: "Riga (Laden)",
        fields: {
          photo: { url: "https://files.example.com/shop.png" },
          opened_on: "2024-02-29",
          hours: [{ fields: { days: "Montag bis Freitag" } }, {}],
        },
        blocks: [{ fields: { quote: "Herrlich" } }],
      })
    })

    it("can be a type without blocks", async () => {
      startWith(changed({ hasBlocks: false }))

      const refused = await post("", { type: TYPE, ...riga() })
      expect(refused.status).toBe(400)
      expect(refused.data.errors).toMatchObject([
        { path: "blocks", code: "not_in_type" },
      ])
      const { id } = await change("", {
        type: TYPE,
        title: "Riga",
        slug: "riga",
        fields: { address: "Here" },
      })
      await publish(id)
      expect((await visit()).data.entry.blocks).toEqual([])
    })

    it("keeps the blocks from before the type had none, until they are taken out", async () => {
      const { id } = await create()
      await publish(id)
      const { entry } = (await api.get(`${ENTRIES}/${id}`, admin)).data
      const { revision, title, slug, fields, translations, blocks } =
        entry.draft
      expect(blocks.length).toBeGreaterThan(0)
      expect((await visit()).data.entry.blocks).toHaveLength(blocks.length)
      startWith(changed({ hasBlocks: false }))
      expect((await visit()).data.entry.blocks).toEqual([])

      const draft = { title, slug, fields, translations }
      const saved = await post(`/${id}`, { revision, ...draft, blocks })
      expect(saved.status).toBe(200)
      expect(saved.data.entry.draft.blocks).toEqual(blocks)
      expect(saved.data.warnings).toMatchObject(
        blocks.map(({ id }: Row) => ({
          path: `blocks.${id}.type`,
          code: "unknown_block",
        }))
      )
      const refused = await post(`/${id}/publish`, {
        revision: saved.data.entry.draft.revision,
      })
      expect(refused.data.errors[0].code).toBe("unknown_block")
      const more = await post(`/${id}`, {
        revision: saved.data.entry.draft.revision,
        ...draft,
        blocks: [...blocks, { type: "testimonial", fields: {} }],
      })
      expect(more.data.errors).toMatchObject([
        { path: "blocks", code: "not_in_type" },
      ])
      // A copy has only what it can be published with.
      const copy = await post(`/${id}/duplicate`)
      expect(copy.data.entry.draft.blocks).toEqual([])

      const without = await post(`/${id}`, {
        revision: saved.data.entry.draft.revision,
        ...draft,
      })
      expect(without.data.warnings).toEqual([])
      await publish(id, without.data.entry.draft.revision)
    })

    describe("whose definition is gone", () => {
      it("is not there for visitors, and comes back with it", async () => {
        const { id } = await create()
        await publish(id)
        const before = (await visit()).data.entry
        const rows = await everything()

        startWith()
        expect(blockTypes.has("testimonial")).toBe(true)
        expect((await visit()).status).toBe(404)
        expect((await visit(`/${TYPE}`)).status).toBe(404)
        // The rest of the admin still works.
        const { data } = await api.get(ENTRIES, admin)
        expect(data.entries).toMatchObject([{ id, type: TYPE }])
        const save = await post(`/${id}`, { revision: 1, ...riga() })
        expect(save.status).toBe(400)
        expect((await post(`/${id}/publish`, { revision: 1 })).status).toBe(400)
        expect((await post("", { type: TYPE })).status).toBe(400)

        startWith(...ofStore)
        expect((await visit()).data.entry).toEqual(before)
        expect(await everything()).toEqual(rows)
      })

      it("can be read, taken offline and deleted", async () => {
        const { id } = await create()
        await publish(id)
        startWith()

        const { data } = await api.get(`${ENTRIES}/${id}`, admin)
        expect(data.entry).toMatchObject({ type: TYPE, status: "published" })
        expect((await post(`/${id}/duplicate`)).status).toBe(400)
        // Undone as for any other.
        await expect(
          failingUnpublishWorkflow(getContainer()).run({ input: { id } })
        ).rejects.toMatchObject({ message: "A later step" })
        const after = await api.get(`${ENTRIES}/${id}`, admin)
        expect(after.data.entry.status).toBe("published")

        await change(`/${id}/unpublish`)
        expect((await api.delete(`${ENTRIES}/${id}`, admin)).status).toBe(200)
        const left = await api.get(ENTRIES, admin)
        expect(left.data.count).toBe(0)
        // Nobody knows the table any more, as for a block.
        expect((await everything()).shop_location).toHaveLength(1)
      })
    })
  },
})
