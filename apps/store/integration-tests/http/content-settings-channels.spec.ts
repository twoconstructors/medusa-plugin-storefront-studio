/** Site settings that one sales channel has of its own. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  deleteSalesChannelsWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  EntryEvents,
  PlacementEvents,
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioDeleteChannelEntryWorkflow,
  storefrontStudioDeleteEntryWorkflow,
  type CreateEntryWorkflowInput,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const IMAGES = "/admin/content/images"
const PLACEMENTS = "/admin/content/placements"
const DE = "de-DE"
const EVENTS = [...Object.values(EntryEvents), PlacementEvents.CHANGED]
const TABLES = [
  "entry",
  "entry_locale",
  "entry_translation",
  "entry_version",
  "image_usage",
  "placement",
  "settings",
  "social_link",
]

const failStep = createStep(
  "test-fail-channel-settings",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingCreateWorkflow = createWorkflow(
  "failing-create-channel-settings",
  function (input: CreateEntryWorkflowInput) {
    const created = storefrontStudioCreateEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(created)
  }
)

const failingDeleteWorkflow = createWorkflow(
  "failing-delete-channel-settings",
  function (input: { id: string }) {
    const deleted = storefrontStudioDeleteEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(deleted)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    /** The ids of two sales channels. */
    let webshop: string
    let outlet: string
    let events: { name: string; data: Row }[]

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    const medusa = () => getContainer().resolve(Modules.TRANSLATION)
    const channels = () => getContainer().resolve(Modules.SALES_CHANNEL)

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
    /** The entry of a change that has to succeed. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, data }).toMatchObject({ path, status: 200 })
      return data.entry
    }
    const get = async (id: string): Promise<Row> =>
      (await request("get", `${ENTRIES}/${id}`)).data.entry
    const tryToCreate = async (
      sales_channel_id: string | null,
      more: object = {}
    ) => await post("", { type: "settings", sales_channel_id, ...more })
    const create = async (
      sales_channel_id: string | null,
      more: object = {}
    ): Promise<Row> =>
      await change("", { type: "settings", sales_channel_id, ...more })
    const copy = async (sales_channel_id: string) =>
      await create(sales_channel_id, { copy_default: true })
    /** Changes the current draft, whichever revision it has. */
    const save = async (
      id: string,
      fields: object,
      more: object = {}
    ): Promise<Row> => {
      const { revision } = (await get(id)).draft
      return await change(`/${id}`, { revision, fields, ...more })
    }
    const publish = async (id: string): Promise<Row> =>
      await change(`/${id}/publish`, {
        revision: (await get(id)).draft.revision,
      })
    const remove = async (id: string) =>
      await request("delete", `${ENTRIES}/${id}`)
    /** The path and the code of each error. */
    const problems = ({ status, data }: Row): string[] => {
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_content",
      })
      return data.errors.map(({ path, code }: Row) => `${path} ${code}`)
    }

    const german = (texts: Record<string, string>) => ({
      translations: {
        [DE]: {
          fields: Object.fromEntries(
            Object.entries(texts).map(([name, value]) => [name, { value }])
          ),
        },
      },
    })
    /** A name and a link, also in German. */
    const saveTexts = async (id: string, name: string): Promise<Row> =>
      await save(
        id,
        {
          site_name: name,
          social_links: [
            {
              fields: { network: "x", link: "https://x.example.com" },
              translations: { [DE]: { link: { value: "https://de.example.com" } } },
            },
          ],
        },
        german({ site_name: `${name} (de)` })
      )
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

    const rows = async (table: string): Promise<Row[]> =>
      (await dbConnection.raw("select * from ?? order by id", [table])).rows
    /** Everything that the plugin has stored of entries, and its texts in Medusa. */
    const everything = async (): Promise<Record<string, Row[]>> => {
      const found: Record<string, Row[]> = {}
      for (const table of TABLES) {
        found[table] = await rows(`storefront_studio_${table}`)
      }
      // Without their ids: texts that are put back are new rows.
      found.texts = (await rows("translation"))
        .filter(
          ({ reference, deleted_at }) =>
            reference.startsWith("storefront_studio_") && deleted_at === null
        )
        .map(({ reference_id, locale_code, translations }) => ({
          reference_id,
          locale_code,
          translations,
        }))
        .sort((a, b) => (a.reference_id < b.reference_id ? -1 : 1))
      return found
    }
    const NOTHING = Object.fromEntries(
      [...TABLES, "texts"].map((table) => [table, []])
    )
    /** The entry of each placement, by its channel. */
    const sets = async () =>
      new Map(
        (await rows("storefront_studio_placement"))
          .filter(({ role }) => role === "settings")
          .map(({ sales_channel_id, entry_id }) => [sales_channel_id, entry_id])
      )

    const until = async (isDone: () => boolean | Promise<boolean>) => {
      for (let tries = 0; tries < 200; tries++) {
        if (await isDone()) {
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
      throw new Error("It did not happen")
    }
    /** Waits until so many changes wait for a lock in the database. */
    const untilWaiting = async (changes: number) =>
      await until(async () => {
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        return rows[0].count === changes
      })
    /** Keeps others from changing the settings of a channel until the commit. */
    const holdSlot = async (channel: string) => {
      const holder = await dbConnection.transaction()
      await holder.raw(
        "select pg_advisory_xact_lock(hashtextextended(?, 0))",
        [`storefront_studio_placement:settings:${channel}`]
      )
      return holder
    }
    const deleteChannels = async (...ids: string[]) =>
      await deleteSalesChannelsWorkflow(getContainer()).run({ input: { ids } })
    /** What the plugin runs for a deleted channel, done by hand. */
    const deleteEntryOf = async (sales_channel_id: string, role = "settings") =>
      (
        await storefrontStudioDeleteChannelEntryWorkflow(getContainer()).run({
          input: { role, sales_channel_id },
        })
      ).result.deleted
    /** Publishes a page and makes it the homepage of a channel. */
    const createHomepage = async (sales_channel_id: string): Promise<Row> => {
      const { id } = await change("", {
        type: "page",
        title: "Home",
        slug: "home",
      })
      await publish(id)
      const { status } = await request("post", PLACEMENTS, {
        role: "homepage",
        sales_channel_id,
        entry_id: id,
      })
      expect(status).toBe(200)
      return await get(id)
    }
    const deletedEvent = (id: string) => ({
      name: EntryEvents.DELETED,
      data: { id, type: "settings", product_id: null, collection_id: null, category_id: null, slug: null, locales: [] },
    })

    const record = async ({ name, data }: { name: string; data: Row }) => {
      events.push({ name, data })
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result } = await createSalesChannelsWorkflow(container).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      webshop = result[0].id
      outlet = result[1].id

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

      events = []
      for (const name of EVENTS) {
        container
          .resolve(Modules.EVENT_BUS)
          .subscribe(name, record, { subscriberId: `test-${name}` })
      }
    })

    afterEach(() => {
      jest.restoreAllMocks()
      for (const name of EVENTS) {
        getContainer()
          .resolve(Modules.EVENT_BUS)
          .unsubscribe(name, record, { subscriberId: `test-${name}` })
      }
    })

    describe("creating a set for a channel", () => {
      it("makes an empty draft with a placement in the channel", async () => {
        const byDefault = await saveTexts((await create(null)).id, "Shop")

        for (const more of [{}, { copy_default: false }]) {
          const { status, data } = await tryToCreate(webshop, more)
          expect(status).toBe(200)
          expect(data.warnings).toEqual([])
          expect(data.entry).toMatchObject({
            type: "settings",
            status: "draft",
            live: null,
            placements: [
              {
                id: expect.stringMatching(/^sfplace_/),
                role: "settings",
                sales_channel_id: webshop,
              },
            ],
            draft: {
              revision: 1,
              title: "",
              slug: "",
              sales_channel_ids: null,
              fields: { site_name: "", social_links: [] },
              translations: {},
            },
          })
          expect(await get(data.entry.id)).toEqual(data.entry)
        }
        // The second time, it was there. The default one is as it was.
        expect((await sets()).size).toBe(2)
        expect(await get(byDefault.id)).toEqual(byDefault)
      })

      it("needs no default set, and returns the one that is there", async () => {
        const { id } = await create(webshop)
        const saved = await saveTexts(id, "Web")
        expect(await create(webshop)).toEqual(saved)
        const published = await publish(id)
        // Nothing is copied then, so that there is no default does not matter.
        expect(await copy(webshop)).toEqual(published)
        expect(await sets()).toEqual(new Map([[webshop, id]]))
      })

      it("copies the default draft, with its translations and images", async () => {
        const logo = await addImage("logo.png")
        const logoDe = await addImage("logo-de.png")
        const { id } = await create(null)
        await saveTexts(id, "Old")
        await publish(id)
        const { draft } = await save(
          id,
          {
            site_name: "Shop",
            logo,
            social_links: [
              {
                fields: { network: "x", link: "https://x.example.com" },
                translations: {
                  [DE]: {
                    link: {
                      value: "https://de.example.com",
                      replaces: "https://medusa.example.com",
                    },
                  },
                },
              },
              { fields: { network: "other", link: "/blog" } },
            ],
          },
          {
            translations: {
              [DE]: {
                is_enabled: false,
                fields: {
                  // Out of date, and it stays so.
                  site_name: {
                    value: "Laden",
                    original: "Old",
                    replaces: "Geschäft",
                  },
                  logo: { value: logoDe },
                },
              },
            },
          }
        )
        const before = await get(id)

        const { status, data } = await tryToCreate(webshop, {
          copy_default: true,
        })

        expect({ status, warnings: data.warnings }).toEqual({
          status: 200,
          warnings: [],
        })
        const { entry } = data
        expect(entry).toMatchObject({
          status: "draft",
          placements: [{ role: "settings", sales_channel_id: webshop }],
          draft: { revision: 1 },
        })
        const { social_links, ...fields } = entry.draft.fields
        const { social_links: links, ...others } = draft.fields
        expect(fields).toEqual(others)
        expect(social_links).toEqual([
          {
            id: expect.stringMatching(/^sfsocial_/),
            fields: links[0].fields,
            translations: {
              [DE]: {
                link: {
                  value: "https://de.example.com",
                  original: "https://x.example.com",
                },
              },
            },
          },
          { ...links[1], id: expect.stringMatching(/^sfsocial_/) },
        ])
        expect(
          new Set([...social_links, ...links].map((link: Row) => link.id)).size
        ).toBe(4)
        expect(entry.draft.translations).toEqual({
          [DE]: {
            is_enabled: false,
            slug: "",
            fields: {
              site_name: { value: "Laden", original: "Old" },
              logo: { value: logoDe, original: logo },
            },
          },
        })
        expect(await get(id)).toEqual(before)

        // Both name the images, and count their translations.
        const { data: listed } = await request(
          "get",
          `${ENTRIES}?type=settings`
        )
        const [own, byDefault] = [entry.id, id].map((wanted) =>
          listed.entries.find((found: Row) => found.id === wanted)
        )
        expect(own.translation_status).toEqual(byDefault.translation_status)
        for (const image of [logo, logoDe]) {
          const { data } = await request("get", `${IMAGES}/${image}`)
          expect(data.image.usage_count).toBe(2)
        }

        // Each has rows of its own when both are live.
        await publish(entry.id)
        const live = await everything()
        expect(live.settings.map(({ entry_id }) => entry_id).sort()).toEqual(
          [id, entry.id].sort()
        )
        expect(
          live.social_link.filter(({ entry_id }) => entry_id === id)
        ).toHaveLength(1)
        expect(
          live.social_link.filter(({ entry_id }) => entry_id === entry.id)
        ).toHaveLength(2)
      })

      it("keeps the copy and the default apart", async () => {
        const { id } = await create(null)
        await saveTexts(id, "Shop")
        const own = await copy(webshop)

        const changed = await saveTexts(id, "Store")
        expect(await get(own.id)).toEqual(own)
        expect(await copy(webshop)).toEqual(own)

        await saveTexts(own.id, "Web")
        expect(await get(id)).toEqual(changed)
      })

      it("refuses a copy when there is no default to copy", async () => {
        await create(outlet)
        const refused = ["copy_default nothing_to_copy"]
        expect(
          problems(await tryToCreate(webshop, { copy_default: true }))
        ).toEqual(refused)

        // Nor is the default a copy of itself, whether it is there or not.
        for (const channel of [{}, { sales_channel_id: null }]) {
          const body = { type: "settings", copy_default: true, ...channel }
          expect(problems(await post("", body))).toEqual(refused)
          await create(null)
          expect(problems(await post("", body))).toEqual(refused)
        }
        expect([...(await sets()).keys()].sort()).toEqual([outlet, null].sort())
      })

      it("makes one for each channel when several are created at once", async () => {
        const { id } = await create(null)
        await saveTexts(id, "Shop")

        const answers = await Promise.all(
          Array.from({ length: 4 }, () => [copy(webshop), copy(outlet)]).flat()
        )

        const ofChannel = (channel: string) =>
          answers.filter(
            ({ placements }) => placements[0].sales_channel_id === channel
          )
        for (const channel of [webshop, outlet]) {
          const found = ofChannel(channel)
          expect(found).toHaveLength(4)
          for (const entry of found) {
            expect(entry).toEqual(found[0])
          }
        }
        expect(await sets()).toEqual(
          new Map([
            [null, id],
            [webshop, ofChannel(webshop)[0].id],
            [outlet, ofChannel(outlet)[0].id],
          ])
        )
        expect(await rows("storefront_studio_entry")).toHaveLength(3)
      })

      it("refuses a channel that there is not", async () => {
        await create(null)
        const before = await everything()
        await channels().softDeleteSalesChannels([outlet])

        for (const channel of ["sc_nope", "", outlet]) {
          for (const more of [{}, { copy_default: true }]) {
            const { status, data } = await tryToCreate(channel, more)
            expect({ channel, status, type: data.type }).toEqual({
              channel,
              status: 400,
              type: "invalid_data",
            })
            expect(data.message).toContain(`"${channel}"`)
          }
        }
        // What is no id at all, or no choice.
        for (const body of [
          { sales_channel_id: 1 },
          // PostgreSQL cannot take it.
          { sales_channel_id: "\u0000" },
          { sales_channel_id: webshop, copy_default: "yes" },
        ]) {
          expect((await post("", { type: "settings", ...body })).status).toBe(
            400
          )
        }
        expect(await everything()).toEqual(before)
      })

      it("takes nothing else, and no other type takes the two keys", async () => {
        expect(
          problems(
            await tryToCreate(webshop, {
              title: "Web",
              fields: { site_name: "Web" },
            })
          )
        ).toEqual(["title unknown_field", "fields unknown_field"])
        for (const more of [{}, { product_id: "prod_1" }]) {
          const type = "product_id" in more ? "product" : "page"
          // It does not matter whether there is such a channel.
          for (const sales_channel_id of [webshop, "sc_nope"]) {
            expect(
              problems(
                await post("", {
                  type,
                  sales_channel_id,
                  copy_default: true,
                  ...more,
                })
              )
            ).toEqual([
              "sales_channel_id unknown_field",
              "copy_default unknown_field",
            ])
          }
        }
        expect(await everything()).toEqual(NOTHING)
      })

      it("is undone when a later step fails, unless it was there", async () => {
        const { id } = await create(null)
        await saveTexts(id, "Shop")
        const before = await everything()
        const fail = async () =>
          await expect(
            failingCreateWorkflow(getContainer()).run({
              input: {
                type: "settings",
                sales_channel_id: webshop,
                copy_default: true,
                user_id: null,
              },
            })
          ).rejects.toMatchObject({ message: "A later step" })

        await fail()
        expect(await everything()).toEqual(before)

        const own = await copy(webshop)
        await fail()
        expect(await get(own.id)).toEqual(own)
      })
    })

    describe("deleting a channel's set", () => {
      it("takes its placement with it, and leaves the default", async () => {
        const { id } = await create(null)
        await saveTexts(id, "Shop")
        await publish(id)
        const before = await everything()
        const own = await copy(webshop)
        await publish(own.id)
        await saveTexts(own.id, "Not published")

        const { status, data } = await remove(own.id)

        expect({ status, data }).toEqual({
          status: 200,
          data: { id: own.id, object: "entry", deleted: true },
        })
        expect(await everything()).toEqual(before)
        await until(() => events.length === 3)
        // None is about the placement.
        expect(events.map(({ name }) => name)).toEqual([
          EntryEvents.PUBLISHED,
          EntryEvents.PUBLISHED,
          EntryEvents.DELETED,
        ])
        expect(events[2]).toEqual(deletedEvent(own.id))

        // The next one is new.
        expect((await create(webshop)).draft.fields.site_name).toBe("")
        expect((await remove(id)).data.type).toBe("not_allowed")
      })

      it("gives a create that waits for it a copy, not an empty set", async () => {
        const { id } = await create(null)
        await saveTexts(id, "Shop")
        const old = await copy(webshop)
        const holder = await holdSlot(webshop)

        // The create still finds the old set, and gets the lock after the delete.
        const removing = remove(old.id)
        await untilWaiting(1)
        const creating = tryToCreate(webshop, { copy_default: true })
        await untilWaiting(2)
        await holder.commit()

        expect((await removing).status).toBe(200)
        const { status, data } = await creating
        expect(status).toBe(200)
        expect(data.entry.id).not.toBe(old.id)
        expect(data.entry.draft.fields.site_name).toBe("Shop")
        expect(await sets()).toEqual(
          new Map([
            [null, id],
            [webshop, data.entry.id],
          ])
        )
      })

      it("leaves a create that waits for it nothing without a default", async () => {
        const old = await create(webshop)
        const holder = await holdSlot(webshop)

        const removing = remove(old.id)
        await untilWaiting(1)
        const creating = tryToCreate(webshop, { copy_default: true })
        await untilWaiting(2)
        await holder.commit()

        expect((await removing).status).toBe(200)
        expect(problems(await creating)).toEqual([
          "copy_default nothing_to_copy",
        ])
        expect(await everything()).toEqual(NOTHING)
      })

      it("is all or nothing when it fails, with the texts in Medusa", async () => {
        const { id } = await create(webshop)
        await saveTexts(id, "Web")
        await publish(id)
        const before = await everything()
        expect(before.texts).toHaveLength(2)
        // Fails on the commit, after everything else.
        await dbConnection.raw(
          `create function test_refuse() returns trigger language plpgsql as
           $$ begin raise exception 'Refused'; end $$`
        )
        await dbConnection.raw(
          `create constraint trigger test_refuse
           after delete on storefront_studio_placement
           deferrable initially deferred
           for each row execute function test_refuse()`
        )
        const deleted = jest.spyOn(medusa(), "deleteTranslations")
        try {
          expect((await remove(id)).status).toBe(500)
        } finally {
          await dbConnection.raw("drop function test_refuse cascade")
        }

        expect(deleted).toHaveBeenCalledTimes(1)
        expect(await everything()).toEqual(before)
      })

      it("is permanent when a later step fails, for the placement too", async () => {
        const { id } = await create(webshop)
        await saveTexts(id, "Web")
        await publish(id)

        await expect(
          failingDeleteWorkflow(getContainer()).run({ input: { id } })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(await everything()).toEqual(NOTHING)
        // The channel is free again.
        expect((await create(webshop)).id).not.toBe(id)
      })
    })

    describe("a channel that is deleted in Medusa", () => {
      it("loses its set, live or not, and no other channel does", async () => {
        const { id } = await create(null)
        await saveTexts(id, "Shop")
        await publish(id)
        const { result } = await createSalesChannelsWorkflow(
          getContainer()
        ).run({ input: { salesChannelsData: [{ name: "Wholesale" }] } })
        const kept = await copy(result[0].id)
        await publish(kept.id)
        const before = await everything()

        const live = await copy(webshop)
        await publish(live.id)
        await saveTexts(live.id, "Not published")
        const draft = await copy(outlet)
        const isDeleted = ({ name }: { name: string }) =>
          name === EntryEvents.DELETED

        // One of them as the admin does it.
        await request("delete", `/admin/sales-channels/${webshop}`)
        await deleteChannels(outlet)

        await until(() => events.filter(isDeleted).length === 2)
        expect(events.filter(isDeleted)).toEqual([
          deletedEvent(live.id),
          deletedEvent(draft.id),
        ])
        expect(await everything()).toEqual(before)
        expect(events.map(({ name }) => name)).not.toContain(
          PlacementEvents.CHANGED
        )
      })

      it("loses its homepage too, also when its set cannot be deleted", async () => {
        const page = await createHomepage(webshop)
        const { id } = await create(webshop)
        await saveTexts(id, "Web")
        const own = await publish(id)
        const { texts } = await everything()

        const failing = jest
          .spyOn(medusa(), "deleteTranslations")
          .mockRejectedValue(new Error("Medusa is down"))
        await deleteChannels(webshop)
        await until(() => failing.mock.calls.length === 1)
        await until(
          async () => (await rows("storefront_studio_placement")).length === 1
        )

        // Whole, with its placement and its texts.
        expect(await get(id)).toEqual(own)
        expect((await everything()).texts).toEqual(texts)
        expect(await get(page.id)).toMatchObject({
          status: "published",
          placements: [],
        })

        // It can be done again by hand.
        failing.mockRestore()
        expect(await deleteEntryOf(webshop)).toMatchObject({
          id,
          type: "settings",
        })
        expect(await deleteEntryOf(webshop)).toBeNull()
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { id: page.id },
        ])
      })

      it("loses its set also when its homepage cannot be removed", async () => {
        const page = await createHomepage(webshop)
        await create(webshop)
        const failing = jest
          .spyOn(service(), "deleteChannelPlacements")
          .mockRejectedValueOnce(new Error("It failed"))

        await deleteChannels(webshop)

        await until(async () => (await sets()).size === 0)
        expect(failing).toHaveBeenCalledTimes(1)
        expect(await get(page.id)).toEqual(page)
        expect(await rows("storefront_studio_entry")).toMatchObject([
          { id: page.id },
        ])
      })

      it("keeps a page that is its homepage, whichever role is named", async () => {
        const page = await createHomepage(webshop)
        // Without the event, so that the placement stays.
        await channels().softDeleteSalesChannels([webshop])
        const before = await everything()

        for (const role of ["homepage", "nope"]) {
          await expect(deleteEntryOf(webshop, role)).rejects.toMatchObject({
            type: "invalid_data",
          })
        }

        expect(await everything()).toEqual(before)
        expect(await get(page.id)).toEqual(page)
      })

      it("keeps its set when it is there, or there again", async () => {
        const { id } = await create(webshop)
        await saveTexts(id, "Web")
        await publish(id)
        const before = await everything()
        expect(await deleteEntryOf(webshop)).toBeNull()

        // Without the event, so that only the run below is about it.
        await channels().softDeleteSalesChannels([webshop])
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select id from storefront_studio_entry where id = ? for update",
          [id]
        )
        // It has seen that the channel is gone, and waits for the entry.
        const deleting = deleteEntryOf(webshop)
        await untilWaiting(1)
        await channels().restoreSalesChannels([webshop])
        await holder.commit()

        expect(await deleting).toBeNull()
        expect(await everything()).toEqual(before)
      })

      it("gets no set from a create that is about to store one", async () => {
        const { id } = await create(null)
        await saveTexts(id, "Shop")
        await create(outlet)
        const holder = await holdSlot(webshop)

        // It has seen the channel, and waits for the lock.
        const creating = tryToCreate(webshop, { copy_default: true })
        await untilWaiting(1)
        await deleteChannels(webshop, outlet)
        // Nobody looks for the set of the first one again after this.
        await until(async () => (await sets()).size === 1)
        await holder.commit()

        const { status, data } = await creating
        expect({ status, type: data.type }).toEqual({
          status: 400,
          type: "invalid_data",
        })
        expect(await sets()).toEqual(new Map([[null, id]]))
        expect(await rows("storefront_studio_entry")).toHaveLength(1)
      })

      it("has nothing left when it is created and deleted at once", async () => {
        const { result } = await createSalesChannelsWorkflow(
          getContainer()
        ).run({
          input: {
            salesChannelsData: Array.from({ length: 8 }, (_, index) => ({
              name: `Channel ${index}`,
            })),
          },
        })
        const ids = result.map((channel) => channel.id)

        const [answers] = await Promise.all([
          Promise.all(ids.map((channel) => tryToCreate(channel))),
          deleteChannels(...ids),
        ])

        for (const { status } of answers) {
          expect([200, 400]).toContain(status)
        }
        await until(async () => (await sets()).size === 0)
        expect(await everything()).toEqual(NOTHING)
      })
    })

    it("is named by its placement where an image is in use", async () => {
      const image = await addImage("logo.png")
      const byDefault = await create(null)
      await save(byDefault.id, { site_name: "Shop", logo: image })
      await publish(byDefault.id)
      await save(byDefault.id, { site_name: "Shop" })
      await publish(byDefault.id)
      const own = await create(webshop)
      await save(own.id, { site_name: "Web", logo: image })

      const used_in = [
        {
          id: own.id,
          type: "settings",
          product_id: null,
          collection_id: null,
          category_id: null,
          title: "",
          placements: own.placements,
        },
      ]
      const { data } = await request("get", `${IMAGES}/${image}`)
      expect(data.image).toMatchObject({ usage_count: 1 })
      expect(data.image.used_in).toEqual(used_in)
      expect(data.image.earlier_versions).toEqual([
        {
          id: byDefault.id,
          type: "settings",
          product_id: null,
          collection_id: null,
          category_id: null,
          title: "",
          placements: byDefault.placements,
          count: 1,
        },
      ])
      const refused = await request("delete", `${IMAGES}/${image}`)
      expect({ status: refused.status, code: refused.data.code }).toEqual({
        status: 400,
        code: "image_in_use",
      })
      expect(refused.data.used_in).toEqual(used_in)

      // Only the set of the channel used it.
      jest
        .spyOn(getContainer().resolve(Modules.FILE), "deleteFiles")
        .mockResolvedValue(undefined)
      await deleteChannels(webshop)
      await until(async () => (await sets()).size === 1)
      expect((await request("delete", `${IMAGES}/${image}`)).data).toEqual({
        id: image,
        object: "image",
        deleted: true,
      })
    })
  },
})
