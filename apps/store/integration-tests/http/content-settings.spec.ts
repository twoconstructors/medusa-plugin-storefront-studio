/** Site settings: an entry of the type `settings`, whose placement says whose it is. */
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
  PlacementEvents,
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const PLACEMENTS = "/admin/content/placements"
const DE = "de-DE"
const FR = "fr-FR"
const EVENTS = [...Object.values(EntryEvents), PlacementEvents.CHANGED]

const failStep = createStep(
  "test-fail-settings",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

/** What someone else does between the creation and the step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined
const meanwhileStep = createStep("test-meanwhile-settings", async () => {
  await meanwhile()
  return new StepResponse(null)
})

const failingCreateWorkflow = createWorkflow(
  "failing-create-settings",
  function (input: { type: string; user_id: null }) {
    const created = storefrontStudioCreateEntryWorkflow.runAsStep({ input })
    meanwhileStep()
    failStep()
    return new WorkflowResponse(created)
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-settings",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config
    let events: { name: string; data: Row }[]

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const request = async (
      method: "get" | "post" | "delete",
      url: string,
      data?: object
    ): Promise<Row> =>
      await api
        .request({ method, url, data, ...admin })
        .catch(({ response }) => response)
    const post = async (path: string, body: object = {}) =>
      await request("post", `${ENTRIES}${path}`, body)
    /** The answer to a change that has to succeed. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data
    }
    const get = async (id: string): Promise<Row> =>
      (await request("get", `${ENTRIES}/${id}`)).data.entry
    const create = async (): Promise<Row> =>
      (await change("", { type: "settings" })).entry
    const save = async (
      id: string,
      revision: number,
      fields: object,
      more: object = {}
    ): Promise<Row> =>
      (await change(`/${id}`, { revision, fields, ...more })).entry
    const publish = async (id: string, revision: number): Promise<Row> =>
      (await change(`/${id}/publish`, { revision })).entry
    /** The path and the code of each error. */
    const problems = ({ status, data }: Row): string[] => {
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_content",
      })
      return data.errors.map(({ path, code }: Row) => `${path} ${code}`)
    }
    const NOT_ALLOWED = { status: 400, type: "not_allowed" }
    const refusal = ({ status, data }: Row) => ({ status, type: data.type })

    const link = (network: string, more: object = {}) => ({
      fields: { network, link: `https://${network}.example.com` },
      ...more,
    })
    const inGerman = (texts: Record<string, object>) => ({
      translations: { [DE]: texts },
    })
    const linksOf = (entry: Row): Row[] => entry.draft.fields.social_links
    const idsOf = (rows: Row[]): string[] => rows.map(({ id }) => id)

    const rows = async (table: string, order = "id"): Promise<Row[]> =>
      (
        await dbConnection.raw("select * from ?? order by ??", [
          `storefront_studio_${table}`,
          order,
        ])
      ).rows
    const withoutTimes = ({ updated_at: _time, ...row }: Row) => row
    /** What is live, and what Medusa has of it. */
    const live = async () => ({
      entry: (await rows("entry")).map(withoutTimes),
      settings: (await rows("settings")).map(withoutTimes),
      links: (await rows("social_link", "rank")).map(withoutTimes),
      placements: (await rows("placement")).map(withoutTimes),
      versions: (await rows("entry_version")).map(withoutTimes),
      texts: (
        await dbConnection.raw(
          `select reference, reference_id, locale_code, translations
           from translation where reference like 'storefront_studio_%'
           order by reference_id, locale_code`
        )
      ).rows,
    })
    const inMedusa = async (reference_id: string): Promise<Row | undefined> =>
      (await medusa().listTranslations({ reference_id, locale_code: DE }))[0]
        ?.translations as Row | undefined
    /** Writes texts as Medusa's own screen does. */
    const edit = async (id: string, translations: Record<string, string>) => {
      const [found] = await medusa().listTranslations({
        reference_id: id,
        locale_code: DE,
      })
      const { status } = await request("post", "/admin/translations/batch", {
        update: [{ id: found.id, translations }],
      })
      expect(status).toBe(200)
    }
    /** Adds an image without a file: this is not about files. */
    const addImage = async (name: string): Promise<string> =>
      (
        await service().createImage({
          id: `sfimage_${name}`,
          file_id: `file_${name}`,
          url: `https://files.example.com/${name}`,
          name,
          type: "image/png",
          size: 70,
          width: 1,
          height: 1,
          created_by: null,
        })
      ).id

    const until = async (isDone: () => boolean) => {
      for (let tries = 0; tries < 100 && !isDone(); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }
    /** The names of the events up to that of a page published now, without it. */
    const eventsSoFar = async () => {
      const { entry } = await change("", {
        type: "page",
        title: "Marker",
        slug: "marker",
      })
      await publish(entry.id, 1)
      const isMarker = ({ data }: { data: Row }) => data.id === entry.id
      await until(() => events.some(isMarker))
      return events.filter((event) => !isMarker(event))
    }
    const record = async ({ name, data }: { name: string; data: Row }) => {
      events.push({ name, data })
    }

    beforeEach(async () => {
      meanwhile = async () => undefined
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

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: [{ locale_code: DE }, { locale_code: FR }],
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

    describe("creating the default set", () => {
      it("makes an empty draft and its placement, without an event", async () => {
        const { status, data } = await post("", {
          type: "settings",
          sales_channel_id: null,
        })
        expect(status).toBe(200)
        expect(data).toEqual({
          entry: {
            id: expect.stringMatching(/^sfentry_/),
            type: "settings",
            product_id: null,
            collection_id: null,
            category_id: null,
            status: "draft",
            created_at: expect.any(String),
            published_at: null,
            ends_at: null,
            end_refusal: null,
            scheduled: null,
            live: null,
            placements: [
              {
                id: expect.stringMatching(/^sfplace_/),
                role: "settings",
                sales_channel_id: null,
              },
            ],
            medusa_edits: [],
            old_addresses: [],
            draft: {
              revision: 1,
              title: "",
              slug: "",
              sales_channel_ids: null,
              fields: {
                site_name: "",
                logo: "",
                footer_text: "",
                email: "",
                phone: "",
                announcement: "",
                social_links: [],
                seo_title: "",
                seo_description: "",
                seo_image: "",
              },
              translations: {},
              blocks: [],
              saved_at: expect.any(String),
              saved_by: { id: expect.any(String), name: "anna@example.com" },
            },
          },
          warnings: [],
        })
        expect(await get(data.entry.id)).toEqual(data.entry)
        const placements = await request("get", PLACEMENTS)
        expect(placements.data.placements).toEqual([
          { ...data.entry.placements[0], entry_id: data.entry.id },
        ])
        expect(await eventsSoFar()).toEqual([])
      })

      it("returns the one that is there", async () => {
        const { id } = await create()
        const saved = await save(id, 1, { site_name: "Shop" })
        expect(await create()).toEqual(saved)
        const published = await publish(id, 2)
        expect(await create()).toEqual(published)
        expect(await rows("placement")).toHaveLength(1)
      })

      it("makes one when eight are created at once", async () => {
        const answers = await Promise.all(
          Array.from({ length: 8 }, () => post("", { type: "settings" }))
        )
        expect(answers.map(({ status }) => status)).toEqual(Array(8).fill(200))
        const [{ data }] = answers
        for (const answer of answers) {
          expect(answer.data).toEqual(data)
        }
        expect(await rows("entry")).toMatchObject([
          { id: data.entry.id, type: "settings", record_id: null },
        ])
        expect(await rows("entry_version")).toHaveLength(1)
        expect(await rows("placement")).toMatchObject([
          { role: "settings", sales_channel_id: null, entry_id: data.entry.id },
        ])
      })

      it("has a lock that also holds for another server", async () => {
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select pg_advisory_xact_lock(hashtextextended('storefront_studio_placement:settings:', 0))"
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
          "insert into storefront_studio_entry (id, type) values ('sfentry_other', 'settings')"
        )
        await holder.raw(
          `insert into storefront_studio_entry_version
             (id, entry_id, status, revision, title, slug, entry_ids, block_ids, content)
           values ('sfver_other', 'sfentry_other', 'draft', 1, '', '', '{}', '{}', ?)`,
          [JSON.stringify({ title: "", slug: "", fields: {}, blocks: [] })]
        )
        await holder.raw(
          `insert into storefront_studio_placement (id, role, entry_id)
           values ('sfplace_other', 'settings', 'sfentry_other')`
        )
        expect({ waiting, isDone }).toEqual({ waiting: 1, isDone: false })
        await holder.commit()

        expect((await created).id).toBe("sfentry_other")
        expect(await rows("entry")).toHaveLength(1)
      })

      it("takes nothing but the type", async () => {
        expect(
          problems(
            await post("", {
              type: "settings",
              title: "Settings",
              fields: { site_name: "Shop" },
              product_id: "prod_1",
            })
          )
        ).toEqual([
          "title unknown_field",
          "fields unknown_field",
          "product_id unknown_field",
        ])
        expect(await rows("entry")).toEqual([])
        expect(await rows("placement")).toEqual([])
      })

      const fail = async () =>
        await expect(
          failingCreateWorkflow(getContainer()).run({
            input: { type: "settings", user_id: null },
          })
        ).rejects.toMatchObject({ message: "A later step" })

      it("is undone when a later step fails, unless it was there", async () => {
        await fail()
        for (const table of ["entry", "entry_version", "placement"]) {
          expect(await rows(table)).toEqual([])
        }

        const entry = await create()
        await fail()
        expect(await get(entry.id)).toEqual(entry)
      })

      it("is not undone when someone else has saved it since", async () => {
        let saved: Row = {}
        meanwhile = async () => {
          const { id } = await create()
          saved = await save(id, 1, { site_name: "Shop" })
        }
        await fail()
        expect(await get(saved.id)).toEqual(saved)
        expect(saved.placements).toHaveLength(1)
      })
    })

    describe("a draft", () => {
      it("has no title, address, channels or blocks", async () => {
        const { id } = await create()
        const answer = await post(`/${id}`, {
          revision: 1,
          title: "Settings",
          slug: "settings",
          sales_channel_ids: [],
          fields: { site_name: "Shop" },
          translations: {
            [DE]: { title: { value: "Einstellungen" }, slug: "einstellungen" },
          },
          blocks: [{ type: "hero", fields: { heading: "Hello" } }],
        })
        expect(problems(answer).sort()).toEqual([
          "blocks not_in_type",
          "sales_channel_ids not_in_type",
          "slug not_in_type",
          "title not_in_type",
          `translations.${DE}.slug not_in_type`,
          `translations.${DE}.title not_in_type`,
        ])
        // As the server returns them.
        const saved = await save(
          id,
          1,
          { site_name: "Shop" },
          { title: "", slug: "", sales_channel_ids: null, blocks: [] }
        )
        expect(saved.draft).toMatchObject({
          title: "",
          slug: "",
          sales_channel_ids: null,
          blocks: [],
        })
      })

      it("refuses a network that there is not, and a wrong list", async () => {
        const { id } = await create()
        const refused = async (social_links: unknown) =>
          problems(
            await post(`/${id}`, { revision: 1, fields: { social_links } })
          )
        expect(
          await refused([
            link("myspace"),
            { fields: { network: "x", link: "javascript:alert(1)" } },
            { fields: { name: "X" } },
          ])
        ).toEqual([
          "fields.social_links.0.fields.network invalid_option",
          "fields.social_links.1.fields.link invalid_link",
          "fields.social_links.2.fields.name unknown_field",
        ])
        expect(await refused("x")).toEqual([
          "fields.social_links invalid_type",
        ])
        expect(await refused(Array(101).fill({}))).toEqual([
          "fields.social_links too_many_items",
        ])
      })

      it("keeps the ids of its links when they move", async () => {
        const { id } = await create()
        const german = inGerman({ link: { value: "https://de.example.com" } })
        const first = await save(id, 1, {
          social_links: [link("x", german), link("other")],
        })
        const [a, b] = linksOf(first)
        expect(a).toEqual({
          id: expect.stringMatching(/^sfsocial_/),
          fields: { network: "x", link: "https://x.example.com" },
          translations: {
            [DE]: {
              link: {
                value: "https://de.example.com",
                original: "https://x.example.com",
              },
            },
          },
        })
        const moved = await save(id, 2, {
          social_links: [link("tiktok"), b, a],
        })
        const [added, ...others] = linksOf(moved)
        expect(others).toEqual([b, a])
        expect(idsOf([a, b])).not.toContain(added.id)

        // An undo in the editor brings one back.
        await save(id, 3, { social_links: [b] })
        expect(linksOf(await save(id, 4, { social_links: [a, b] }))).toEqual([
          a,
          b,
        ])
      })

      it("refuses an id that a link cannot have", async () => {
        const { id } = await create()
        const [a] = linksOf(await save(id, 1, { social_links: [link("x")] }))
        const refused = async (...social_links: object[]) =>
          problems(
            await post(`/${id}`, { revision: 2, fields: { social_links } })
          )
        expect(
          await refused(a, { ...a, id: "sffaqitem_1" }, { ...a, id: "x" })
        ).toEqual([
          "fields.social_links.1.id invalid_id",
          "fields.social_links.2.id invalid_id",
        ])
        expect(await refused(a, a)).toEqual([
          `fields.social_links.${a.id}.id duplicate_id`,
        ])

        // One that another entry has.
        await dbConnection.raw(
          "insert into storefront_studio_entry (id, type) values ('sfentry_other', 'settings')"
        )
        await dbConnection.raw(
          `insert into storefront_studio_entry_version
             (id, entry_id, status, revision, title, slug, entry_ids, block_ids, content)
           values ('sfver_other', 'sfentry_other', 'draft', 1, '', '', '{}', '{sfsocial_other}', ?)`,
          [
            JSON.stringify({
              fields: { social_links: [link("x", { id: "sfsocial_other" })] },
              blocks: [],
            }),
          ]
        )
        expect(await refused(a, { ...a, id: "sfsocial_other" })).toEqual([
          "fields.social_links.sfsocial_other.id duplicate_id",
        ])
      })

      it("warns of a language that the store does not have", async () => {
        const { id } = await create()
        const { entry, warnings } = await change(`/${id}`, {
          revision: 1,
          fields: {
            social_links: [
              link("x"),
              link("other", {
                translations: { lv: { link: { value: "https://lv.example.com" } } },
              }),
            ],
          },
        })
        expect(warnings).toMatchObject([
          {
            path: `fields.social_links.${linksOf(entry)[1].id}.translations.lv`,
            code: "unknown_locale",
          },
        ])
      })

      it("counts its texts, but not a link", async () => {
        const { id } = await create()
        await save(
          id,
          1,
          {
            site_name: "Shop",
            announcement: "Sale",
            social_links: [link("x")],
          },
          {
            translations: {
              [DE]: {
                fields: {
                  site_name: { value: "Laden", original: "Store" },
                },
              },
            },
          }
        )
        const { data } = await request("get", `${ENTRIES}?type=settings`)
        expect(data.entries).toMatchObject([
          {
            id,
            translation_status: [
              { locale: DE, total: 2, missing: 1, outdated: 1 },
              { locale: FR, total: 2, missing: 2, outdated: 0 },
            ],
          },
        ])
      })

      it("is a use of the images that it names", async () => {
        const logo = await addImage("logo.png")
        const german = await addImage("german.png")
        const { id } = await create()
        await save(
          id,
          1,
          { logo },
          { translations: { [DE]: { fields: { seo_image: { value: german } } } } }
        )
        for (const image of [logo, german]) {
          const refused = await request(
            "delete",
            `/admin/content/images/${image}`
          )
          expect(refused.status).toBe(400)
          expect(refused.data).toMatchObject({
            code: "image_in_use",
            used_in: [{ id, type: "settings" }],
          })
        }
      })
    })

    describe("publishing", () => {
      it("needs a name, and an address and a network of each link", async () => {
        const { id } = await create()
        const saved = await save(id, 1, {
          social_links: [{ fields: { network: "facebook" } }, link("x"), {}],
        })
        const [a, , c] = linksOf(saved)
        // A choice has its first option as long as nobody has chosen.
        expect(c.fields).toEqual({ network: "instagram", link: "" })
        expect(
          problems(await post(`/${id}/publish`, { revision: 2 }))
        ).toEqual([
          "fields.site_name required",
          `fields.social_links.${a.id}.fields.link required`,
          `fields.social_links.${c.id}.fields.link required`,
        ])
        expect(await rows("settings")).toEqual([])
      })

      it("makes the links live, which keep their ids over a move", async () => {
        const { id } = await create()
        const german = inGerman({ link: { value: "https://de.example.com" } })
        const saved = await save(id, 1, {
          site_name: "Shop",
          social_links: [link("x", german), link("youtube"), link("other")],
        })
        const [a, b, c] = linksOf(saved)
        const published = await publish(id, 2)
        expect(published).toMatchObject({
          status: "published",
          live: { slug: "" },
        })
        expect(await rows("settings")).toMatchObject([
          { entry_id: id, site_name: "Shop", logo: "", seo_title: "" },
        ])
        const liveLinks = async () =>
          (await rows("social_link", "rank")).map(
            ({ id, entry_id, rank, network, link }) => ({
              id,
              entry_id,
              rank,
              network,
              link,
            })
          )
        const expected = (...links: Row[]) =>
          links.map(({ id: linkId, fields }, rank) => ({
            id: linkId,
            entry_id: id,
            rank,
            ...fields,
          }))
        expect(await liveLinks()).toEqual(expected(a, b, c))
        expect(await inMedusa(a.id)).toEqual({ link: "https://de.example.com" })

        // One is removed, with its texts, and the others move.
        const typeRow = (await rows("settings"))[0].id
        await save(id, 2, { site_name: "Shop", social_links: [c, b] })
        expect(await liveLinks()).toEqual(expected(a, b, c))
        await publish(id, 3)
        expect(await liveLinks()).toEqual(expected(c, b))
        expect(await inMedusa(a.id)).toBeUndefined()
        expect((await rows("settings"))[0].id).toBe(typeRow)
        expect(await rows("placement")).toHaveLength(1)

        const event = {
          name: EntryEvents.PUBLISHED,
          data: { id, type: "settings", product_id: null, collection_id: null, category_id: null, slug: null },
        }
        expect(await eventsSoFar()).toMatchObject([event, event])
      })

      it("puts everything back when a later step fails", async () => {
        const { id } = await create()
        const german = (value: string) => ({
          translations: { [DE]: { fields: { site_name: { value } } } },
        })
        const link_ = inGerman({ link: { value: "https://de.example.com" } })
        const saved = await save(
          id,
          1,
          { site_name: "Shop", social_links: [link("x", link_), link("other")] },
          german("Laden")
        )
        const failToPublish = async (revision: number) =>
          await expect(
            failingPublishWorkflow(getContainer()).run({
              input: { id, revision, user_id: null },
            })
          ).rejects.toMatchObject({ message: "A later step" })

        // The first one: its placement does not keep it live.
        await failToPublish(2)
        expect(await get(id)).toEqual(saved)
        expect(await rows("settings")).toEqual([])
        expect(await rows("social_link")).toEqual([])

        await publish(id, 2)
        const [a, b] = linksOf(saved)
        await save(
          id,
          2,
          {
            site_name: "Store",
            social_links: [
              link("tiktok"),
              b,
              {
                id: a.id,
                fields: { network: "x", link: "https://new.example.com" },
                ...inGerman({ link: { value: "https://neu.example.com" } }),
              },
            ],
          },
          german("Geschäft")
        )
        const before = await live()
        expect(before.links).toHaveLength(2)
        await failToPublish(3)
        expect(await live()).toEqual(before)

        // Without the failure, it is what is live.
        await publish(id, (await get(id)).draft.revision)
        expect(
          (await rows("social_link", "rank")).map(({ link }) => link)
        ).toEqual([
          "https://tiktok.example.com",
          "https://other.example.com",
          "https://new.example.com",
        ])
        expect(await inMedusa(a.id)).toEqual({
          link: "https://neu.example.com",
        })
      })

      it("finds a text of a link that was edited in Medusa", async () => {
        const { id } = await create()
        const german = inGerman({ link: { value: "https://de.example.com" } })
        const saved = await save(id, 1, {
          site_name: "Shop",
          social_links: [link("x", german)],
        })
        const [a] = linksOf(saved)
        await publish(id, 2)
        await edit(a.id, { link: "https://medusa.example.com" })
        const path = `fields.social_links.${a.id}.translations.${DE}.link`

        expect((await get(id)).medusa_edits).toEqual([
          {
            path,
            locale: DE,
            published: "https://de.example.com",
            medusa: "https://medusa.example.com",
          },
        ])
        expect(
          problems(await post(`/${id}/publish`, { revision: 2 }))
        ).toEqual([`${path} changed_in_medusa`])

        const settled = inGerman({
          link: {
            value: "https://de.example.com",
            replaces: "https://medusa.example.com",
          },
        })
        await save(id, 2, {
          site_name: "Shop",
          social_links: [{ ...a, ...settled }],
        })
        const published = await publish(id, 3)
        expect(published.medusa_edits).toEqual([])
        expect(await inMedusa(a.id)).toEqual({ link: "https://de.example.com" })
        // It is used up.
        expect(linksOf(published)[0].translations[DE].link).toEqual({
          value: "https://de.example.com",
          original: "https://x.example.com",
        })
      })

      it("does not take a title from Medusa for an edit", async () => {
        const { id } = await create()
        await save(id, 1, { site_name: "Shop" })
        await publish(id, 2)
        await medusa().createTranslations({
          reference: "storefront_studio_entry",
          reference_id: id,
          locale_code: DE,
          translations: { title: "Einstellungen" },
        })
        expect((await get(id)).medusa_edits).toEqual([])
        await publish(id, 2)
      })
    })

    it("gets the links of a restored version back, with their ids", async () => {
      const { id } = await create()
      const german = inGerman({ link: { value: "https://de.example.com" } })
      const saved = await save(id, 1, {
        site_name: "Shop",
        social_links: [link("x", german), link("other")],
      })
      const before = linksOf(saved)
      await publish(id, 2)
      await save(id, 2, { site_name: "Store", social_links: [link("tiktok")] })

      const { entry: restored } = await change(`/${id}/versions/1/restore`, {
        revision: 3,
      })
      expect(restored.draft.fields).toEqual(saved.draft.fields)
      expect(linksOf(restored)).toEqual(before)
      await publish(id, 4)
      expect(idsOf(await rows("social_link", "rank"))).toEqual(idsOf(before))
    })

    it("cannot be unpublished, duplicated, previewed or deleted", async () => {
      const { id } = await create()
      const refusals = async () => {
        for (const path of ["unpublish", "duplicate", "preview-token"]) {
          const answer = await post(`/${id}/${path}`)
          expect({ path, ...refusal(answer) }).toEqual({ path, ...NOT_ALLOWED })
        }
        const deleted = await request("delete", `${ENTRIES}/${id}`)
        expect(refusal(deleted)).toEqual(NOT_ALLOWED)
        expect(deleted.data.code).toBeUndefined()
      }

      await refusals()
      await save(id, 1, { site_name: "Shop" })
      const published = await publish(id, 2)
      await refusals()
      expect(
        refusal(await post(`/${id}/preview-token`, { version: 1 }))
      ).toEqual(NOT_ALLOWED)
      // What there is not has the usual answer.
      expect(
        (await post(`/${id}/preview-token`, { version: 2 })).status
      ).toBe(404)
      // No route makes a token for it. One would not show it either.
      for (const version of [null, 1]) {
        expect(await service().findPreview(id, version, [])).toBeUndefined()
      }
      expect(await get(id)).toEqual(published)
      expect(await rows("entry")).toHaveLength(1)
    })

    it("has a placement that the placement routes leave alone", async () => {
      const { id, placements } = await create()
      const page = (
        await change("", { type: "page", title: "Home", slug: "home" })
      ).entry
      await publish(page.id, 1)
      for (const entry_id of [id, page.id]) {
        expect(
          refusal(
            await request("post", PLACEMENTS, {
              role: "settings",
              sales_channel_id: null,
              entry_id,
            })
          )
        ).toEqual(NOT_ALLOWED)
      }
      expect(
        refusal(
          await request("delete", `${PLACEMENTS}/${placements[0].id}`)
        )
      ).toEqual(NOT_ALLOWED)
      // Settings are no homepage either.
      await save(id, 1, { site_name: "Shop" })
      await publish(id, 2)
      expect(
        refusal(
          await request("post", PLACEMENTS, {
            role: "homepage",
            sales_channel_id: null,
            entry_id: id,
          })
        )
      ).toEqual(NOT_ALLOWED)
      expect((await get(id)).placements).toEqual(placements)
      expect(await rows("placement")).toHaveLength(1)
    })

    it("is not among the entries that a storefront finds by address", async () => {
      const { id } = await create()
      await save(id, 1, { site_name: "Shop" })
      await publish(id, 2)
      for (const path of ["settings", "settings/settings"]) {
        const { status } = await api
          .get(`/store/content/entries/${path}`, storefront)
          .catch(({ response }) => response)
        expect({ path, status }).toEqual({ path, status: 404 })
      }
    })
  },
})
