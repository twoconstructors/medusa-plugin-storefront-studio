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
  PlacementEvents,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioRemoveChannelPlacementsWorkflow,
  storefrontStudioRemovePlacementWorkflow,
  storefrontStudioSetPlacementWorkflow,
  type SetPlacementWorkflowInput,
} from "medusa-plugin-storefront-studio/workflows"
import { rowsOf } from "../rows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const PLACEMENTS = "/admin/content/placements"

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-placements",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingSetWorkflow = createWorkflow(
  "failing-set-placement",
  function (input: SetPlacementWorkflowInput) {
    const set = storefrontStudioSetPlacementWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(set)
  }
)

const failingRemoveWorkflow = createWorkflow(
  "failing-remove-placement",
  function (input: { id: string }) {
    const removed = storefrontStudioRemovePlacementWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(removed)
  }
)

const failingRemoveChannelWorkflow = createWorkflow(
  "failing-remove-channel-placements",
  function (input: { sales_channel_id: string }) {
    const removed = storefrontStudioRemoveChannelPlacementsWorkflow.runAsStep({
      input,
    })
    failStep()
    return new WorkflowResponse(removed)
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-placements",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

const failingPublishAndPlaceWorkflow = createWorkflow(
  "failing-publish-and-place",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    storefrontStudioSetPlacementWorkflow.runAsStep({
      input: {
        role: "homepage",
        sales_channel_id: null,
        entry_id: published.entry.id,
      },
    })
    failStep()
    return new WorkflowResponse(published)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Slot = { sales_channel_id: string | null; entry_id: string }
    let admin: { headers: Record<string, string> }
    /** The ids of two sales channels. */
    let webshop: string
    let outlet: string
    let events: unknown[]

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, config: object = admin) =>
      await api.get(path, config).catch(({ response }) => response)
    const post = async (
      path: string,
      body: object = {},
      config: object = admin
    ) => await api.post(path, body, config).catch(({ response }) => response)
    const remove = async (path: string, config: object = admin) =>
      await api.delete(path, config).catch(({ response }) => response)

    const create = async (
      title: string,
      sales_channel_ids: string[] | null = null
    ) => {
      const { status, data } = await post(ENTRIES, {
        type: "page",
        title,
        slug: title.toLowerCase(),
        sales_channel_ids,
      })
      expect(status).toBe(200)
      return data.entry
    }
    const publish = async (id: string, revision = 1) => {
      const { status, data } = await post(`${ENTRIES}/${id}/publish`, {
        revision,
      })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry
    }
    /** The id of a page that is live in these channels. */
    const createLive = async (
      title: string,
      sales_channel_ids: string[] | null = null
    ): Promise<string> =>
      (await publish((await create(title, sales_channel_ids)).id)).id
    /** Saves the page with other channels and returns the draft's revision. */
    const saveChannels = async (
      id: string,
      sales_channel_ids: string[] | null
    ): Promise<number> => {
      const { draft } = await entryOf(id)
      const { status, data } = await post(`${ENTRIES}/${id}`, {
        revision: draft.revision,
        title: draft.title,
        slug: draft.slug,
        sales_channel_ids,
      })
      expect(status).toBe(200)
      return data.entry.draft.revision
    }

    const requestPlace = async (
      entry_id: string,
      sales_channel_id: string | null
    ) =>
      await post(PLACEMENTS, { role: "homepage", sales_channel_id, entry_id })
    const place = async (entry_id: string, sales_channel_id: string | null) => {
      const { status, data } = await requestPlace(entry_id, sales_channel_id)
      expect({ status, message: data.message }).toEqual({ status: 200 })
      return data.placement
    }
    const refusePlace = async (
      entry_id: string,
      sales_channel_id: string | null,
      message: string
    ) => {
      const before = await placed()
      const { status, data } = await requestPlace(entry_id, sales_channel_id)
      expect(status).toBe(400)
      expect(data).toMatchObject({
        type: "not_allowed",
        message: expect.stringContaining(message),
      })
      expect(await placed()).toEqual(before)
    }

    const entryOf = async (id: string) =>
      (await get(`${ENTRIES}/${id}`)).data.entry
    /** Every placement, with the default first. */
    const placed = async () => (await get(PLACEMENTS)).data.placements
    /** The entry that each homepage has, by its channel. */
    const homepages = async () =>
      new Map(
        (await placed()).map(({ sales_channel_id, entry_id }: Slot) => [
          sales_channel_id,
          entry_id,
        ])
      )

    const until = async (isDone: () => boolean | Promise<boolean>) => {
      for (let tries = 0; tries < 100 && !(await isDone()); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }
    /** The events up to that of a homepage set now, without it. */
    const eventsSoFar = async () => {
      const marker = await createLive("Marker", [outlet])
      await place(marker, outlet)
      const isMarker = (data: unknown) => (data as Slot).entry_id === marker
      await until(() => events.some(isMarker))
      return events.filter((data) => !isMarker(data))
    }

    /**
     * Holds the locks with these keys, starts the requests one by one, each when
     * those before it wait for a lock, and then lets them go. So all have
     * started before any can write, and the first in line goes first.
     */
    const atOnce = async <T>(keys: string[], requests: (() => Promise<T>)[]) => {
      const holder = await dbConnection.transaction()
      for (const key of keys) {
        await holder.raw(
          "select pg_advisory_xact_lock(hashtextextended(?, 0))",
          [key]
        )
      }
      const started: Promise<T>[] = []
      let waiting = 0
      for (const request of requests) {
        started.push(request())
        await until(async () => {
          const { rows } = await dbConnection.raw(
            `select count(*)::int as count from pg_stat_activity
             where datname = current_database() and wait_event_type = 'Lock'`
          )
          waiting = rows[0].count
          return waiting === started.length
        })
      }
      await holder.commit()
      const answers = await Promise.all(started)
      expect(waiting).toBe(requests.length)
      return answers
    }
    const slugLock = (slug: string) => `storefront_studio_slug:page:${slug}`
    const homepageLock = (channel: string | null) =>
      `storefront_studio_placement:homepage:${channel ?? ""}`

    const record = async ({ data }: { data: unknown }) => {
      events.push(data)
    }
    const subscriber = { subscriberId: "test-placements" }

    beforeEach(async () => {
      meanwhile = async () => undefined
      events = []
      const container = getContainer()
      const login = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: login })
      await createUserAccountWorkflow(container).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: login.email, first_name: "Anna" },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", login)
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const { result } = await createSalesChannelsWorkflow(container).run({
        input: {
          salesChannelsData: ["Webshop", "Outlet"].map((name) => ({ name })),
        },
      })
      ;[webshop, outlet] = ["Webshop", "Outlet"].map(
        (name) => result.find((channel) => channel.name === name)!.id
      )
      container
        .resolve(Modules.EVENT_BUS)
        .subscribe(PlacementEvents.CHANGED, record, subscriber)
    })

    afterEach(() => {
      getContainer()
        .resolve(Modules.EVENT_BUS)
        .unsubscribe(PlacementEvents.CHANGED, record, subscriber)
    })

    it("answers 401 without an admin login", async () => {
      const id = await createLive("Home", [webshop])
      const own = await place(id, webshop)

      for (const { status } of [
        await get(PLACEMENTS, {}),
        await post(
          PLACEMENTS,
          { role: "homepage", sales_channel_id: null, entry_id: id },
          {}
        ),
        await remove(`${PLACEMENTS}/${own.id}`, {}),
      ]) {
        expect(status).toBe(401)
      }
      expect(await placed()).toEqual([own])
    })

    describe("setting a homepage", () => {
      it("works at once, for all channels and for one", async () => {
        const everywhere = await createLive("Everywhere")
        const limited = await createLive("Limited", [webshop])

        const own = await place(limited, webshop)
        const byDefault = await place(everywhere, null)
        const alsoOwn = await place(everywhere, outlet)

        expect(byDefault).toEqual({
          id: expect.stringMatching(/^sfplace_/),
          role: "homepage",
          sales_channel_id: null,
          entry_id: everywhere,
        })
        const { data } = await get(PLACEMENTS)
        expect(data).toEqual({
          placements: expect.arrayContaining([own, byDefault, alsoOwn]),
          count: 3,
          offset: 0,
          limit: 20,
        })
        expect(data.placements[0]).toEqual(byDefault)
        expect((await get(`${PLACEMENTS}?limit=1&offset=1`)).data).toEqual({
          placements: [data.placements[1]],
          count: 3,
          offset: 1,
          limit: 1,
        })
        expect(await homepages()).toEqual(
          new Map([
            [null, everywhere],
            [webshop, limited],
            [outlet, everywhere],
          ])
        )
      })

      it("is told by each entry in the admin API", async () => {
        const id = await createLive("Home")
        const other = await createLive("Other")
        const { id: defaultId } = await place(id, null)
        const { id: ownId } = await place(id, webshop)
        const placements = [
          { id: defaultId, role: "homepage", sales_channel_id: null },
          { id: ownId, role: "homepage", sales_channel_id: webshop },
        ]

        expect((await entryOf(id)).placements).toEqual(placements)
        expect((await entryOf(other)).placements).toEqual([])
        const { entries } = (await get(ENTRIES)).data
        expect(
          entries.map((entry: { id: string; placements: unknown }) => [
            entry.id,
            entry.placements,
          ])
        ).toEqual(
          expect.arrayContaining([
            [id, placements],
            [other, []],
          ])
        )
        const saved = await post(`${ENTRIES}/${id}`, {
          revision: 1,
          title: "Home",
          slug: "home",
        })
        expect(saved.data.entry.placements).toEqual(placements)
        expect((await publish(id, 2)).placements).toEqual(placements)
      })

      it("replaces the one before and frees it", async () => {
        const first = await createLive("First")
        const second = await createLive("Second")
        const before = await place(first, null)

        const after = await place(second, null)

        expect(after).toEqual({
          ...before,
          id: expect.stringMatching(/^sfplace_/),
          entry_id: second,
        })
        expect(after.id).not.toBe(before.id)
        expect(await placed()).toEqual([after])
        const { status, data } = await post(`${ENTRIES}/${first}/unpublish`)
        expect(status).toBe(200)
        expect(data.entry).toMatchObject({ status: "draft", placements: [] })
      })

      it("keeps its id when the same page is set again", async () => {
        const id = await createLive("Home")
        const byDefault = await place(id, null)
        const own = await place(id, webshop)

        expect(await place(id, null)).toEqual(byDefault)
        expect(await place(id, webshop)).toEqual(own)
        expect(await placed()).toEqual([byDefault, own])
      })

      it("sends what changed", async () => {
        const first = await createLive("First")
        const second = await createLive("Second")
        const slot = { role: "homepage", sales_channel_id: webshop }

        await place(first, null)
        await place(first, webshop)
        const { id } = await place(second, webshop)
        // Nothing changes, so there is no event.
        await place(second, webshop)
        await remove(`${PLACEMENTS}/${id}`)

        expect(PlacementEvents.CHANGED).toBe(
          "storefront_studio.placement.changed"
        )
        expect(await eventsSoFar()).toEqual([
          {
            role: "homepage",
            sales_channel_id: null,
            entry_id: first,
            previous_entry_id: null,
          },
          { ...slot, entry_id: first, previous_entry_id: null },
          { ...slot, entry_id: second, previous_entry_id: first },
          { ...slot, entry_id: null, previous_entry_id: second },
        ])
      })

      it("refuses a page that is not live there", async () => {
        const draft = await create("Draft")
        const limited = await createLive("Limited", [webshop])
        // Only what is live counts, not the draft.
        await saveChannels(limited, null)

        await refusePlace(draft.id, null, "not live")
        await refusePlace(draft.id, webshop, "not live")
        await refusePlace(limited, outlet, outlet)
        await refusePlace(limited, null, "all sales channels")
        expect(await eventsSoFar()).toEqual([])
      })

      it("refuses what does not exist or is left out", async () => {
        const entry_id = await createLive("Home")
        const body = { role: "homepage", sales_channel_id: null, entry_id }
        const [other] = await rowsOf(service(), "Entry").create([
          { type: "menu", slug: "menu", published_at: new Date() },
        ])

        for (const [wrong, status] of [
          [{ role: "footer" }, 400],
          [{ role: undefined }, 400],
          [{ sales_channel_id: "sc_nope" }, 400],
          [{ sales_channel_id: "\0" }, 400],
          // Not the default by mistake.
          [{ sales_channel_id: undefined }, 400],
          [{ entry_id: other.id }, 400],
          [{ entry_id: undefined }, 400],
          [{ entry_id: "nope" }, 404],
          [{ entry_id: "\0" }, 404],
          [{ extra: true }, 400],
        ] as const) {
          const answer = await post(PLACEMENTS, { ...body, ...wrong })
          expect({ wrong, status: answer.status }).toEqual({ wrong, status })
        }
        expect(await placed()).toEqual([])
      })

      it("leaves one of two pages that are set for a channel at once", async () => {
        const first = await createLive("First")
        const second = await createLive("Second")

        const answers = await atOnce(
          [homepageLock(webshop)],
          [first, second].map((id) => () => requestPlace(id, webshop))
        )

        expect(answers.map(({ status }) => status)).toEqual([200, 200])
        expect(await placed()).toEqual([answers[1].data.placement])
        expect(await homepages()).toEqual(new Map([[webshop, second]]))
        expect(await eventsSoFar()).toMatchObject([
          { entry_id: first, previous_entry_id: null },
          { entry_id: second, previous_entry_id: first },
        ])
      })
    })

    describe("removing a homepage", () => {
      it("works for a channel's own", async () => {
        const id = await createLive("Home")
        const byDefault = await place(id, null)
        const own = await place(id, webshop)

        const { status, data } = await remove(`${PLACEMENTS}/${own.id}`)

        expect(status).toBe(200)
        expect(data).toEqual({ id: own.id, object: "placement", deleted: true })
        expect(await placed()).toEqual([byDefault])
        for (const unknown of [own.id, "%00"]) {
          expect((await remove(`${PLACEMENTS}/${unknown}`)).status).toBe(404)
        }
      })

      it("leaves the one that replaced it", async () => {
        const first = await createLive("First")
        const second = await createLive("Second")
        const outdated = await place(first, webshop)
        const own = await place(second, webshop)

        const { status, data } = await remove(`${PLACEMENTS}/${outdated.id}`)

        expect(status).toBe(404)
        expect(data.type).toBe("not_found")
        expect(await placed()).toEqual([own])
        // Those of the two that were set.
        expect(await eventsSoFar()).toHaveLength(2)
      })

      it("leaves one that replaces it at the same moment", async () => {
        const first = await createLive("First")
        const second = await createLive("Second")
        const outdated = await place(first, webshop)

        const [set, removed] = await atOnce(
          [homepageLock(webshop)],
          [
            () => requestPlace(second, webshop),
            // It has found the first one, and waits.
            () => remove(`${PLACEMENTS}/${outdated.id}`),
          ]
        )

        expect(set.status).toBe(200)
        expect(removed.status).toBe(404)
        expect(await placed()).toEqual([set.data.placement])
      })

      it("of a whole channel takes one that replaces it at the same moment", async () => {
        const first = await createLive("First")
        const second = await createLive("Second")
        await place(first, webshop)

        await atOnce<unknown>(
          [homepageLock(webshop)],
          [
            () => requestPlace(second, webshop),
            () =>
              storefrontStudioRemoveChannelPlacementsWorkflow(
                getContainer()
              ).run({ input: { sales_channel_id: webshop } }),
          ]
        )

        expect(await placed()).toEqual([])
        expect(await eventsSoFar()).toContainEqual({
          role: "homepage",
          sales_channel_id: webshop,
          entry_id: null,
          previous_entry_id: second,
        })
      })

      it("is refused for the default", async () => {
        const byDefault = await place(await createLive("Home"), null)

        const { status, data } = await remove(`${PLACEMENTS}/${byDefault.id}`)

        expect(status).toBe(400)
        expect(data).toMatchObject({
          type: "not_allowed",
          message: expect.stringContaining("replaced"),
        })
        expect(await placed()).toEqual([byDefault])
      })
    })

    describe("a page that is a homepage", () => {
      it("cannot be unpublished or deleted", async () => {
        const id = await createLive("Home")
        const { id: defaultId } = await place(id, null)
        const { id: ownId } = await place(id, outlet)
        const before = await entryOf(id)

        for (const { status, data } of [
          await post(`${ENTRIES}/${id}/unpublish`),
          await remove(`${ENTRIES}/${id}`),
        ]) {
          expect(status).toBe(400)
          expect(data).toEqual({
            type: "not_allowed",
            code: "entry_in_use",
            message: expect.any(String),
            placements: [
              { id: defaultId, role: "homepage", sales_channel_id: null },
              { id: ownId, role: "homepage", sales_channel_id: outlet },
            ],
          })
        }
        expect(await entryOf(id)).toEqual(before)

        await place(await createLive("New"), null)
        await remove(`${PLACEMENTS}/${ownId}`)
        expect((await remove(`${ENTRIES}/${id}`)).status).toBe(200)
      })

      it("cannot leave a channel where it is one", async () => {
        const id = await createLive("Home", [webshop, outlet])
        await place(id, webshop)
        const revision = await saveChannels(id, [outlet])

        const refused = await post(`${ENTRIES}/${id}/publish`, { revision })

        expect(refused.status).toBe(400)
        expect(refused.data).toMatchObject({
          type: "invalid_data",
          code: "invalid_content",
        })
        expect(refused.data.errors).toEqual([
          {
            path: "sales_channel_ids",
            code: "entry_in_use",
            message: expect.stringContaining(webshop),
          },
        ])
        expect((await entryOf(id)).status).toBe("changed")

        // It can leave the other one, and be in more.
        await publish(id, await saveChannels(id, [webshop]))
        await publish(id, await saveChannels(id, null))
      })

      it("stays in all channels while it is the default", async () => {
        const id = await createLive("Home")
        await place(id, null)
        const revision = await saveChannels(id, [webshop, outlet])

        const { status, data } = await post(`${ENTRIES}/${id}/publish`, {
          revision,
        })

        expect(status).toBe(400)
        expect(data.errors).toMatchObject([
          { path: "sales_channel_ids", code: "entry_in_use" },
        ])
      })

      it("has a copy that is none", async () => {
        const id = await createLive("Home")
        const byDefault = await place(id, null)

        const { data } = await post(`${ENTRIES}/${id}/duplicate`)

        expect(data.entry.placements).toEqual([])
        expect((await entryOf(data.entry.id)).placements).toEqual([])
        expect(await placed()).toEqual([byDefault])
      })
    })

    describe("set at once with", () => {
      it("an unpublish that is first, it is refused", async () => {
        const id = await createLive("Home")

        const [unpublished, set] = await atOnce(
          [slugLock("home")],
          [
            () => post(`${ENTRIES}/${id}/unpublish`),
            () => requestPlace(id, null),
          ]
        )

        expect(unpublished.status).toBe(200)
        expect(set.status).toBe(400)
        expect(await entryOf(id)).toMatchObject({
          status: "draft",
          placements: [],
        })
      })

      it("an unpublish or a delete that is later, that one is refused", async () => {
        const id = await createLive("Home")

        const [set, unpublished, deleted] = await atOnce(
          [homepageLock(null)],
          [
            () => requestPlace(id, null),
            () => post(`${ENTRIES}/${id}/unpublish`),
            () => remove(`${ENTRIES}/${id}`),
          ]
        )

        expect(set.status).toBe(200)
        for (const { status, data } of [unpublished, deleted]) {
          expect(status).toBe(400)
          expect(data.code).toBe("entry_in_use")
        }
        expect(await entryOf(id)).toMatchObject({
          status: "published",
          placements: [{ sales_channel_id: null }],
        })
      })

      it("a publish that leaves the channel, that one is refused", async () => {
        const id = await createLive("Home", [webshop, outlet])
        const revision = await saveChannels(id, [outlet])

        const [set, published] = await atOnce(
          [homepageLock(webshop)],
          [
            () => requestPlace(id, webshop),
            // Its first check is made before the homepage is set.
            () => post(`${ENTRIES}/${id}/publish`, { revision }),
          ]
        )

        expect(set.status).toBe(200)
        expect(published.status).toBe(400)
        expect(published.data.errors).toMatchObject([{ code: "entry_in_use" }])
        expect((await entryOf(id)).status).toBe("changed")
      })
    })

    describe("a later step that fails", () => {
      const failToSet = async (
        entry_id: string,
        sales_channel_id: string | null
      ) => {
        await expect(
          failingSetWorkflow(getContainer()).run({
            input: { role: "homepage", sales_channel_id, entry_id },
          })
        ).rejects.toMatchObject({ message: "A later step" })
      }
      const failToRemove = async (id: string) => {
        await expect(
          failingRemoveWorkflow(getContainer()).run({ input: { id } })
        ).rejects.toMatchObject({ message: "A later step" })
      }

      it("puts the old homepage back, with its old id", async () => {
        const old = await createLive("Old")
        const next = await createLive("Next")
        const byDefault = await place(old, null)
        const own = await place(old, webshop)
        let between: { id: string; entry_id: string }[] = []
        meanwhile = async () => {
          between = await placed()
        }

        await failToSet(next, null)

        // The change had been committed.
        expect(between).toMatchObject([{ entry_id: next }, own])
        expect(between[0].id).not.toBe(byDefault.id)
        expect(await placed()).toEqual([byDefault, own])

        await failToSet(next, webshop)
        expect(between).toMatchObject([byDefault, { entry_id: next }])
        expect(await placed()).toEqual([byDefault, own])

        // Setting the same one again has nothing to undo.
        await failToSet(old, webshop)
        expect(await placed()).toEqual([byDefault, own])
        expect(await eventsSoFar()).toHaveLength(2)

        // The old id works again.
        expect((await remove(`${PLACEMENTS}/${own.id}`)).status).toBe(200)
      })

      it("leaves none where there was none", async () => {
        const id = await createLive("Home")

        await failToSet(id, null)
        await failToSet(id, webshop)

        expect(await placed()).toEqual([])
      })

      it("puts a removed one back", async () => {
        const id = await createLive("Home")
        const own = await place(id, webshop)

        await failToRemove(own.id)
        expect(await placed()).toEqual([own])

        await expect(
          failingRemoveChannelWorkflow(getContainer()).run({
            input: { sales_channel_id: webshop },
          })
        ).rejects.toMatchObject({ message: "A later step" })
        expect(await placed()).toEqual([own])
      })

      it("does not undo what someone else chose since", async () => {
        const old = await createLive("Old")
        const next = await createLive("Next")
        const newer = await createLive("Newer")
        await place(old, webshop)

        meanwhile = async () => await place(newer, webshop)
        await failToSet(next, webshop)
        expect(await homepages()).toEqual(new Map([[webshop, newer]]))

        // Also when it is the one that the failed change had set.
        meanwhile = async () => await place(next, webshop)
        await failToSet(next, webshop)
        expect(await homepages()).toEqual(new Map([[webshop, next]]))

        const [{ id: ownId }] = await placed()
        meanwhile = async () => await place(newer, webshop)
        await failToRemove(ownId)
        expect(await homepages()).toEqual(new Map([[webshop, newer]]))
      })

      it("never puts an offline page back", async () => {
        const old = await createLive("Old")
        const next = await createLive("Next")
        await place(old, webshop)
        await place(old, null)

        meanwhile = async () => {
          await place(next, webshop)
          expect((await post(`${ENTRIES}/${old}/unpublish`)).status).toBe(200)
        }
        await failToSet(next, null)

        expect((await entryOf(old)).status).toBe("draft")
        expect(await homepages()).toEqual(
          new Map([
            [null, next],
            [webshop, next],
          ])
        )

        const own = await createLive("Own", [webshop])
        const { id: ownId } = await place(own, webshop)
        meanwhile = async () =>
          expect((await remove(`${ENTRIES}/${own}`)).status).toBe(200)
        await failToRemove(ownId)
        expect(await homepages()).toEqual(new Map([[null, next]]))
      })

      const failToPublish = async (
        workflow: typeof failingPublishWorkflow,
        id: string,
        revision: number
      ) => {
        await expect(
          workflow(getContainer()).run({
            input: { id, revision, user_id: null },
          })
        ).rejects.toMatchObject({ message: "A later step" })
      }
      /** The live title and channels, and the number of published versions. */
      const liveOf = async (id: string) => {
        const [{ title, all_channels }] =
          await service().listStorefrontStudioEntries({ id })
        const { count } = (await get(`${ENTRIES}/${id}/versions`)).data
        return { title, all_channels, count }
      }
      /** Live in the webshop, with a draft that has a new title. */
      const createChanged = async (sales_channel_ids: string[] | null) => {
        const id = await createLive("Old", [webshop])
        const { status } = await post(`${ENTRIES}/${id}`, {
          revision: 1,
          title: "New",
          slug: "old",
          sales_channel_ids,
        })
        expect(status).toBe(200)
        return id
      }

      it("undoes the publish of a page that the same workflow placed", async () => {
        const { id } = await create("Home")
        let between: unknown
        meanwhile = async () => {
          between = await entryOf(id)
        }

        await failToPublish(failingPublishAndPlaceWorkflow, id, 1)

        // Both changes had been committed.
        expect(between).toMatchObject({
          status: "published",
          placements: [{ sales_channel_id: null }],
        })
        expect(await placed()).toEqual([])
        expect((await entryOf(id)).status).toBe("draft")
        expect(await liveOf(id)).toMatchObject({ title: "", count: 0 })
      })

      it("undoes a republish of such a page, and puts the old homepage back", async () => {
        const byDefault = await place(await createLive("Before"), null)
        const id = await createChanged(null)

        await failToPublish(failingPublishAndPlaceWorkflow, id, 2)

        expect(await placed()).toEqual([byDefault])
        expect((await entryOf(id)).status).toBe("changed")
        expect(await liveOf(id)).toEqual({
          title: "Old",
          all_channels: false,
          count: 1,
        })
      })

      it("keeps the publish when its homepage cannot be undone", async () => {
        const before = await createLive("Before")
        await place(before, null)
        const { id } = await create("Home")
        meanwhile = async () =>
          expect((await remove(`${ENTRIES}/${before}`)).status).toBe(200)

        await failToPublish(failingPublishAndPlaceWorkflow, id, 1)

        expect(await homepages()).toEqual(new Map([[null, id]]))
        expect((await entryOf(id)).status).toBe("published")
      })

      it("undoes a republish only as far as a new homepage allows", async () => {
        const id = await createChanged(null)
        meanwhile = async () => await place(id, webshop)
        await failToPublish(failingPublishWorkflow, id, 2)

        // The old state was in that channel too.
        expect(await liveOf(id)).toEqual({
          title: "Old",
          all_channels: false,
          count: 1,
        })

        // But not in all of them.
        meanwhile = async () => await place(id, null)
        await failToPublish(failingPublishWorkflow, id, 2)
        expect(await liveOf(id)).toEqual({
          title: "New",
          all_channels: true,
          count: 2,
        })
        expect(await homepages()).toEqual(
          new Map([
            [null, id],
            [webshop, id],
          ])
        )
      })

      it("leaves a page live that became the homepage since", async () => {
        const { id } = await create("Home")
        meanwhile = async () => await place(id, null)

        await failToPublish(failingPublishWorkflow, id, 1)

        expect(await entryOf(id)).toMatchObject({
          status: "published",
          placements: [{ sales_channel_id: null }],
        })
        // Nor does undoing its creation delete it.
        await service().undoCreateEntry(id)
        expect((await entryOf(id)).status).toBe("published")
      })
    })

    it("loses the homepage of a channel that is deleted, and keeps its page", async () => {
      const id = await createLive("Home", [webshop, outlet])
      const everywhere = await createLive("Everywhere")
      const byDefault = await place(everywhere, null)
      await place(id, webshop)
      const other = await place(id, outlet)

      await deleteSalesChannelsWorkflow(getContainer()).run({
        input: { ids: [webshop] },
      })
      await until(async () => (await placed()).length === 2)

      expect(await placed()).toEqual([byDefault, other])
      const entry = await entryOf(id)
      expect(entry).toMatchObject({
        status: "published",
        placements: [{ sales_channel_id: outlet }],
        draft: { sales_channel_ids: [webshop, outlet] },
      })
      await until(() => events.length === 4)
      expect(events[3]).toEqual({
        role: "homepage",
        sales_channel_id: webshop,
        entry_id: null,
        previous_entry_id: id,
      })
      expect((await requestPlace(everywhere, webshop)).status).toBe(400)
    })
  },
})
