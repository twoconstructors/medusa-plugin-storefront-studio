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
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"
import { NO_IDS, rowsOf } from "../rows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-channels",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-channels",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

const failingUnpublishWorkflow = createWorkflow(
  "failing-unpublish-channels",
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
    let admin: { headers: Record<string, string> }
    /** The ids of three sales channels. */
    let webshop: string
    let outlet: string
    let wholesale: string

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string) =>
      await api.get(`${URL}${path}`, admin).catch(({ response }) => response)
    const post = async (path: string, body: object = {}) =>
      await api
        .post(`${URL}${path}`, body, admin)
        .catch(({ response }) => response)

    const create = async (body: object = {}) => {
      const { status, data } = await post("", { type: "page", ...body })
      expect(status).toBe(200)
      return data.entry
    }
    /** A draft at the address `about`, in these channels. */
    const createAbout = async (
      title: string,
      sales_channel_ids: string[] | null
    ) => await create({ title, slug: "about", sales_channel_ids })
    const publish = async (id: string, revision = 1) => {
      const { status, data } = await post(`/${id}/publish`, { revision })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry
    }
    const refusal = async (id: string, revision = 1) => {
      const { status, data } = await post(`/${id}/publish`, { revision })
      expect(status).toBe(400)
      expect(data.code).toBe("invalid_content")
      return codes(data.errors)
    }
    const codes = (errors: { path: string; code: string }[]) =>
      errors.map(({ path, code }) => `${path} ${code}`)

    const rows = async (table: string): Promise<Row[]> => {
      const { rows } = await dbConnection.raw(
        "select * from ?? order by created_at, id",
        [`storefront_studio_${table}`]
      )
      return rows
    }
    /** Every row that a publish writes, without when it was last written. */
    const everything = async () =>
      await Promise.all(
        ["entry", "entry_channel", "entry_version", "page"].map(async (table) =>
          (await rows(table)).map(({ updated_at: _updated, ...row }) => row)
        )
      )
    /** The channels that an entry is live in: `null` for all. */
    const liveChannels = async (id: string) => {
      const entry = (await rows("entry")).find((row) => row.id === id)
      expect(entry).toBeDefined()
      const ids = (await rows("entry_channel"))
        .filter(({ entry_id }) => entry_id === id)
        .map(({ sales_channel_id }) => sales_channel_id)
        .sort()
      if (entry!.all_channels) {
        expect(ids).toEqual([])
        return null
      }
      return ids
    }
    /** The titles of the pages that are live at the address `about`. */
    const liveAbouts = async () =>
      (await rows("entry"))
        .filter(({ slug }) => slug === "about")
        .map(({ title }) => title)
        .sort()

    /**
     * Holds the lock on the address `about` until all requests wait for it, so
     * that each has made its first check before any can write.
     */
    const atOnce = async <T>(requests: (() => Promise<T>)[]) => {
      const holder = await dbConnection.transaction()
      await holder.raw("select pg_advisory_xact_lock(hashtextextended(?, 0))", [
        "storefront_studio_slug:page:about",
      ])
      const started = requests.map((request) => request())
      let waiting = 0
      for (let tries = 0; waiting < requests.length && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        waiting = rows[0].count
      }
      await holder.commit()
      const answers = await Promise.all(started)
      expect(waiting).toBe(requests.length)
      return answers
    }

    beforeEach(async () => {
      meanwhile = async () => undefined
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
          salesChannelsData: ["Webshop", "Outlet", "Wholesale"].map(
            (name) => ({ name })
          ),
        },
      })
      ;[webshop, outlet, wholesale] = ["Webshop", "Outlet", "Wholesale"].map(
        (name) => result.find((channel) => channel.name === name)!.id
      )
    })

    describe("a draft", () => {
      it("that was stored without channels is in all of them", async () => {
        const [entry] = await rowsOf(service(), "Entry").create([
          { type: "page" },
        ])
        await rowsOf(service(), "EntryVersion").create({
          ...NO_IDS,
          entry_id: entry.id,
          status: "draft",
          revision: 1,
          title: "Old",
          slug: "about",
          content: { title: "Old", slug: "about", fields: {}, blocks: [] },
        })
        await publish((await createAbout("New", [webshop])).id)

        const { draft } = (await get(`/${entry.id}`)).data.entry
        expect(draft.sales_channel_ids).toBeNull()
        const { data } = await post(`/${entry.id}/duplicate`)
        expect(data.entry.draft.sales_channel_ids).toBeNull()

        // It shares the other page's channel.
        expect(await refusal(entry.id)).toEqual(["slug slug_in_use"])
        await post(`/${entry.id}`, { revision: 1, title: "Old", slug: "old" })
        await publish(entry.id, 2)
        expect(await liveChannels(entry.id)).toBeNull()
      })

      it("keeps its channels in the history, a restore and a copy", async () => {
        const { id, draft } = await createAbout("About", [
          outlet,
          webshop,
          outlet,
        ])
        expect(draft.sales_channel_ids).toEqual([outlet, webshop])
        await publish(id)
        const saved = await post(`/${id}`, {
          revision: 1,
          title: "About",
          slug: "about",
        })
        expect(saved.data.entry.draft.sales_channel_ids).toBeNull()
        // Only the draft has changed.
        expect(await liveChannels(id)).toEqual([outlet, webshop].sort())

        const version = await get(`/${id}/versions/1`)
        expect(version.data.version.sales_channel_ids).toEqual([
          outlet,
          webshop,
        ])
        const restored = await post(`/${id}/versions/1/restore`, {
          revision: 2,
        })
        expect(restored.data).toMatchObject({
          entry: { draft: { sales_channel_ids: [outlet, webshop] } },
          warnings: [],
        })
        const copy = await post(`/${id}/duplicate`)
        expect(copy.data.entry.draft.sales_channel_ids).toEqual([
          outlet,
          webshop,
        ])
        expect(await liveChannels(copy.data.entry.id)).toBeNull()
      })

      it("refuses channels of a wrong shape", async () => {
        const { id } = await create()

        const { status, data } = await post(`/${id}`, {
          revision: 1,
          sales_channel_ids: webshop,
        })

        expect(status).toBe(400)
        expect(codes(data.errors)).toEqual(["sales_channel_ids invalid_type"])
      })

      it("is saved with a warning without a channel, and not published", async () => {
        const created = await post("", {
          type: "page",
          title: "About",
          slug: "about",
          sales_channel_ids: [],
        })
        expect(created.status).toBe(200)
        expect(created.data.warnings).toEqual([
          {
            path: "sales_channel_ids",
            code: "required",
            message: expect.any(String),
          },
        ])

        const before = await everything()
        expect(await refusal(created.data.entry.id)).toEqual([
          "sales_channel_ids required",
        ])
        expect(await everything()).toEqual(before)
      })

      it("is saved with a warning about a deleted channel, and not published", async () => {
        const live = await publish(
          (await createAbout("About", [webshop, outlet])).id
        )
        await deleteSalesChannelsWorkflow(getContainer()).run({
          input: { ids: [outlet] },
        })
        const warning = {
          path: "sales_channel_ids",
          code: "unknown_channel",
          message: expect.stringContaining(outlet),
        }

        const saved = await post(`/${live.id}`, {
          revision: 1,
          title: "",
          slug: "about",
          sales_channel_ids: [webshop, outlet],
        })
        expect(saved.status).toBe(200)
        expect(saved.data.warnings).toEqual([warning])
        expect(saved.data.entry.draft.sales_channel_ids).toEqual([
          webshop,
          outlet,
        ])

        const before = await everything()
        // Together with every other problem.
        expect(await refusal(live.id, 2)).toEqual([
          "sales_channel_ids unknown_channel",
          "title required",
        ])
        expect(await everything()).toEqual(before)

        const restored = await post(`/${live.id}/versions/1/restore`, {
          revision: 2,
        })
        expect(restored.status).toBe(200)
        expect(restored.data.warnings).toEqual([warning])
      })
    })

    describe("publishing", () => {
      it("replaces the live channels and keeps the rows that stay", async () => {
        const { id } = await createAbout("About", [webshop, outlet])
        await publish(id)
        const before = await rows("entry_channel")
        const save = async (
          revision: number,
          sales_channel_ids: string[] | null
        ) => {
          const { status } = await post(`/${id}`, {
            revision,
            title: "About",
            slug: "about",
            sales_channel_ids,
          })
          expect(status).toBe(200)
          await publish(id, revision + 1)
        }

        await save(1, [wholesale, outlet])

        expect(await liveChannels(id)).toEqual([outlet, wholesale].sort())
        const isOutlet = (row: Row) => row.sales_channel_id === outlet
        expect((await rows("entry_channel")).find(isOutlet)).toMatchObject({
          id: before.find(isOutlet)!.id,
          created_at: before.find(isOutlet)!.created_at,
        })

        await save(2, null)
        expect(await liveChannels(id)).toBeNull()

        await save(3, [webshop])
        expect(await liveChannels(id)).toEqual([webshop])

        await post(`/${id}/unpublish`)
        expect(await liveChannels(id)).toBeNull()
        expect((await get(`/${id}`)).data.entry.draft).toMatchObject({
          sales_channel_ids: [webshop],
        })
      })
    })

    describe("one address", () => {
      it("can be live in two channels that are apart", async () => {
        const first = await createAbout("First", [webshop])
        await publish(first.id)
        const second = await post("", {
          type: "page",
          title: "Second",
          slug: "about",
          sales_channel_ids: [outlet, wholesale],
        })
        expect(second.data.warnings).toEqual([])

        await publish(second.data.entry.id)

        expect(await liveAbouts()).toEqual(["First", "Second"])
        // Also when one of them is published again.
        await publish(first.id)
      })

      it("is refused in a channel that another page has it in", async () => {
        await publish((await createAbout("First", [webshop, outlet])).id)

        const shared = [webshop, outlet].sort()
        for (const [sales_channel_ids, used_in] of [
          [[outlet, wholesale], [outlet]],
          [null, shared],
        ]) {
          const other = await post("", {
            type: "page",
            title: "Other",
            slug: "about",
            sales_channel_ids,
          })
          expect(other.status).toBe(200)
          expect(codes(other.data.warnings)).toEqual(["slug slug_in_use"])
          // With the page that has it, and the channels that both are in.
          expect(other.data.warnings[0].used_by).toEqual({
            id: expect.any(String),
            title: "First",
            sales_channel_ids: used_in,
          })
          expect(await refusal(other.data.entry.id)).toEqual([
            "slug slug_in_use",
          ])
        }
        expect(await liveAbouts()).toEqual(["First"])
      })

      it("is refused everywhere when the other page is in all", async () => {
        await publish((await createAbout("First", null)).id)

        const other = await createAbout("Other", [webshop])
        expect(await refusal(other.id)).toEqual(["slug slug_in_use"])
        // No channel that this one could choose has the address free.
        const none = await createAbout("None", [])
        expect(await refusal(none.id)).toEqual([
          "slug slug_in_use",
          "sales_channel_ids required",
        ])
        expect(await liveAbouts()).toEqual(["First"])
      })

      it("goes to one of two pages that share a channel and publish at once", async () => {
        const first = await createAbout("First", [webshop, outlet])
        const second = await createAbout("Second", [outlet, wholesale])

        const answers = await atOnce(
          [first, second].map(
            ({ id }) =>
              () =>
                post(`/${id}/publish`, { revision: 1 })
          )
        )

        expect(answers.map(({ status }) => status).sort()).toEqual([200, 400])
        const refused = answers.find(({ status }) => status === 400)!
        expect(codes(refused.data.errors)).toEqual(["slug slug_in_use"])
        const { id, draft } = answers.find(({ status }) => status === 200)!.data
          .entry
        expect(await liveAbouts()).toEqual([draft.title])
        expect(await liveChannels(id)).toEqual(
          [...draft.sales_channel_ids].sort()
        )
        expect(await rows("entry_channel")).toHaveLength(2)
      })

      it("goes to both when they share none", async () => {
        const first = await createAbout("First", [webshop])
        const second = await createAbout("Second", [outlet])

        const answers = await atOnce(
          [first, second].map(
            ({ id }) =>
              () =>
                post(`/${id}/publish`, { revision: 1 })
          )
        )

        expect(answers.map(({ status }) => status)).toEqual([200, 200])
        expect(await liveAbouts()).toEqual(["First", "Second"])
      })
    })

    describe("a later step that fails", () => {
      /** Live in two channels, with a draft that leaves the webshop. */
      const createMoving = async () => {
        const { id } = await createAbout("Old", [webshop, outlet])
        await publish(id)
        const { status } = await post(`/${id}`, {
          revision: 1,
          title: "New",
          slug: "about",
          sales_channel_ids: [outlet, wholesale],
        })
        expect(status).toBe(200)
        return id
      }
      const failToPublish = async (id: string, revision: number) => {
        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision, user_id: null },
          })
        ).rejects.toMatchObject({ message: "A later step" })
      }

      it("puts the old channels back", async () => {
        const id = await createMoving()
        const before = await everything()
        let between: unknown
        meanwhile = async () => {
          between = await liveChannels(id)
        }

        await failToPublish(id, 2)

        // The publish had been committed.
        expect(between).toEqual([outlet, wholesale].sort())
        expect(await everything()).toEqual(before)
      })

      it("puts a page back in all channels, or in none", async () => {
        const live = await createAbout("Everywhere", null)
        await publish(live.id)
        await post(`/${live.id}`, {
          revision: 1,
          title: "Everywhere",
          slug: "about",
          sales_channel_ids: [webshop],
        })
        const draft = await create({
          title: "Draft",
          slug: "draft",
          sales_channel_ids: [webshop],
        })
        const before = await everything()

        await failToPublish(live.id, 2)
        await failToPublish(draft.id, 1)

        expect(await everything()).toEqual(before)
      })

      it("puts the channels of an unpublished page back", async () => {
        const id = await createMoving()
        const before = await everything()

        await expect(
          failingUnpublishWorkflow(getContainer()).run({ input: { id } })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(await everything()).toEqual(before)
      })

      it("leaves the page offline when another took its address in a channel it had left", async () => {
        const id = await createMoving()
        const other = await createAbout("Other", [webshop])
        meanwhile = async () => await publish(other.id)

        await failToPublish(id, 2)

        expect(await liveAbouts()).toEqual(["Other"])
        expect(await liveChannels(id)).toBeNull()
        expect(await liveChannels(other.id)).toEqual([webshop])
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "draft",
          draft: { title: "New", sales_channel_ids: [outlet, wholesale] },
        })
        expect((await get(`/${id}/versions`)).data.count).toBe(1)
      })

      it("puts the page back when the other one is in no channel of it", async () => {
        const { id } = await createAbout("Old", [webshop])
        await publish(id)
        await post(`/${id}`, {
          revision: 1,
          title: "New",
          slug: "new",
          sales_channel_ids: [webshop],
        })
        const other = await createAbout("Other", [outlet])
        meanwhile = async () => await publish(other.id)

        await failToPublish(id, 2)

        expect(await liveAbouts()).toEqual(["Old", "Other"])
        expect(await liveChannels(id)).toEqual([webshop])
      })
    })
  },
})
