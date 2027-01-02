import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createUserAccountWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

const failStep = createStep(
  "test-fail",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingChangesWorkflow = createWorkflow(
  "failing-changes",
  function (input: {
    create: { type: string; content: unknown; user_id: string | null }
    save: {
      id: string
      revision: number
      content: unknown
      user_id: string | null
    }
  }) {
    const created = storefrontStudioCreateEntryWorkflow.runAsStep({
      input: input.create,
    })
    storefrontStudioSaveDraftWorkflow.runAsStep({ input: input.save })
    failStep()
    return new WorkflowResponse(created)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Config = { headers: Record<string, string> }
    let anna: Config
    let ben: Config

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

    const signIn = async (first_name: string, last_name?: string) => {
      const email = `${first_name.toLowerCase()}@example.com`
      const password = "supersecret"
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } })
      await createUserAccountWorkflow(getContainer()).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email, first_name, last_name },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      })
      return { headers: { authorization: `Bearer ${data.token}` } }
    }

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, config: object = anna) =>
      await api.get(`${URL}${path}`, config).catch(({ response }) => response)
    const post = async (path: string, body: object, config: object = anna) =>
      await api
        .post(`${URL}${path}`, body, config)
        .catch(({ response }) => response)

    const create = async (body: object = {}) => {
      const { status, data } = await post("", { type: "page", ...body })
      expect(status).toBe(200)
      return data.entry
    }

    const hero = (fields: object = {}, id?: string) => ({
      ...(id && { id }),
      type: "hero",
      fields,
    })

    /**
     * Holds the drafts of these entries until two requests wait for them, so
     * that both have started before either can write.
     */
    const atOnce = async <T>(ids: string[], requests: () => Promise<T>[]) => {
      const holder = await dbConnection.transaction()
      await holder.raw(
        "select id from storefront_studio_entry_version where entry_id = any(?) for update",
        [ids]
      )
      const answers = Promise.all(requests())
      let waiting = 0
      for (let tries = 0; waiting < 2 && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        waiting = rows[0].count
      }
      await holder.commit()
      const result = await answers
      expect(waiting).toBe(2)
      return result
    }

    beforeEach(async () => {
      anna = await signIn("Anna", "Berg")
      ben = await signIn("Ben")
    })

    describe("without an admin login", () => {
      it("answers 401 on every route", async () => {
        const { id } = await create({ title: "About us" })

        for (const answer of [
          await get("", {}),
          await get(`/${id}`, {}),
          await post("", { type: "page" }, {}),
          await post(`/${id}`, { revision: 1, title: "Mine" }, {}),
          await post(`/${id}/duplicate`, {}, {}),
        ]) {
          expect(answer.status).toBe(401)
        }
        expect((await get("")).data).toMatchObject({
          count: 1,
          entries: [{ id, draft: { revision: 1, title: "About us" } }],
        })
      })
    })

    describe("creating", () => {
      it("stores a draft that is not live and says who saved it", async () => {
        const { status, data } = await post("", {
          type: "page",
          title: "About us",
          slug: "about-us",
          fields: { seo_title: "About" },
          blocks: [hero({ heading: "Hello" })],
        })

        expect(status).toBe(200)
        expect(data).toEqual({
          entry: {
            id: expect.stringMatching(/^sfentry_/),
            type: "page",
            product_id: null,
            collection_id: null,
            category_id: null,
            status: "draft",
            created_at: expect.stringMatching(/^\d{4}-.*Z$/),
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
              title: "About us",
              slug: "about-us",
              sales_channel_ids: null,
              fields: {
                seo_title: "About",
                seo_description: "",
                seo_image: "",
                hide_from_search: false,
              },
              translations: {},
              blocks: [
                {
                  // The prefix of the Hero's own table.
                  id: expect.stringMatching(/^sfhero_/),
                  type: "hero",
                  locales: null,
                  fields: {
                    heading: "Hello",
                    text: "",
                    image: "",
                    button_label: "",
                    button_link: "",
                  },
                  translations: {},
                },
              ],
              saved_at: expect.stringMatching(/^\d{4}-.*Z$/),
              saved_by: { id: expect.any(String), name: "Anna Berg" },
            },
          },
          warnings: [],
        })
        expect((await get(`/${data.entry.id}`)).data).toEqual({
          entry: data.entry,
        })

        const [entry] = await service().listStorefrontStudioEntries()
        expect(entry).toMatchObject({ title: "", slug: null, published_at: null })
        expect(await service().listStorefrontStudioPages()).toEqual([])
      })

      it("accepts a draft with nothing but a type", async () => {
        const entry = await create()

        expect(entry.draft).toMatchObject({ title: "", slug: "", blocks: [] })
      })

      it("refuses every block id, because the server gives them", async () => {
        const { status, data } = await post("", {
          type: "page",
          blocks: [hero(), hero({}, "sfhero_1")],
        })

        expect(status).toBe(400)
        expect(data).toMatchObject({
          code: "invalid_content",
          errors: [{ path: "blocks.1.id", code: "invalid_id" }],
        })
        expect(await service().listStorefrontStudioEntries()).toEqual([])
      })

      it("refuses an unknown type", async () => {
        const { status, data } = await post("", { type: "banner" })

        expect(status).toBe(400)
        expect(data).toMatchObject({
          type: "invalid_data",
          message: 'There is no content type "banner".',
        })
        expect((await get("")).data.count).toBe(0)
      })
    })

    describe("saving", () => {
      it("replaces the whole draft and raises its revision", async () => {
        const before = await create({
          title: "Old",
          slug: "old",
          fields: { seo_title: "Old" },
          blocks: [hero({ heading: "A" }), hero({ heading: "B" })],
        })

        const { status, data } = await post(
          `/${before.id}`,
          { revision: 1, title: "New", slug: "new", blocks: [] },
          ben
        )

        expect(status).toBe(200)
        expect(data).toMatchObject({
          entry: {
            draft: {
              revision: 2,
              title: "New",
              slug: "new",
              fields: { seo_title: "" },
              blocks: [],
              saved_by: { name: "Ben" },
            },
          },
          warnings: [],
        })
        expect(Date.parse(data.entry.draft.saved_at)).toBeGreaterThan(
          Date.parse(before.draft.saved_at)
        )
        expect((await get(`/${before.id}`)).data.entry).toEqual(data.entry)

        const [version] = await service().listStorefrontStudioEntryVersions()
        expect(version).toMatchObject({
          title: "New",
          slug: "new",
          content: { title: "New", slug: "new" },
        })
        expect(version.created_by).not.toBe(version.updated_by)
      })

      it("keeps the ids of blocks and gives new ones an id", async () => {
        const { id, draft } = await create({
          blocks: [hero({ heading: "A" }), hero({ heading: "B" })],
        })
        const [a, b] = draft.blocks

        const saved = await post(`/${id}`, {
          revision: 1,
          blocks: [
            b,
            { type: "rich_text" },
            { ...a, fields: { heading: "A2" } },
          ],
        })
        const blocks = saved.data.entry.draft.blocks

        expect(blocks.map((block) => block.id)).toEqual([
          b.id,
          expect.stringMatching(/^sfrich_/),
          a.id,
        ])
        expect(blocks[2].fields.heading).toBe("A2")

        // An undo in the editor brings back a block that a save removed.
        await post(`/${id}`, { revision: 2, blocks: [] })
        const undone = await post(`/${id}`, { revision: 3, blocks })
        expect(undone.data.entry.draft.blocks).toEqual(blocks)
      })

      it("refuses the id of another entry's block", async () => {
        const other = await create({ blocks: [hero()] })
        const [{ id: taken }] = other.draft.blocks
        const entry = await create({ title: "Mine" })

        const save = await post(`/${entry.id}`, {
          revision: 1,
          blocks: [hero({}, taken)],
        })

        expect(save.status).toBe(400)
        expect(save.data).toMatchObject({
          type: "invalid_data",
          code: "invalid_content",
          errors: [{ path: `blocks.${taken}.id`, code: "duplicate_id" }],
        })
        expect((await get(`/${entry.id}`)).data.entry).toEqual(entry)
      })

      it("gives an id that two entries add at once to one of them", async () => {
        const first = await create()
        const second = await create()
        const save = { revision: 1, blocks: [hero({}, "sfhero_undone")] }

        const answers = await atOnce([first.id, second.id], () => [
          post(`/${first.id}`, save),
          post(`/${second.id}`, save),
        ])

        expect(answers.map(({ status }) => status).sort()).toEqual([200, 400])
        const refused = answers.find(({ status }) => status === 400)!
        expect(refused.data.errors).toMatchObject([{ code: "duplicate_id" }])
      })

      it("refuses an id that the block's own table could not have", async () => {
        const entry = await create({ blocks: [hero()] })
        const [stored] = entry.draft.blocks

        const { status, data } = await post(`/${entry.id}`, {
          revision: 1,
          blocks: [
            hero({}, "x"),
            { id: "sfhero_1", type: "rich_text" },
            // A stored block that becomes another type.
            { id: stored.id, type: "rich_text" },
          ],
        })

        expect(status).toBe(400)
        expect(data.errors).toMatchObject([
          { path: "blocks.0.id", code: "invalid_id" },
          { path: "blocks.1.id", code: "invalid_id" },
          { path: "blocks.2.id", code: "invalid_id" },
        ])
        expect((await get(`/${entry.id}`)).data.entry).toEqual(entry)
      })

      it("accepts a draft without its required fields", async () => {
        const { id } = await create()

        const { status, data } = await post(`/${id}`, {
          revision: 1,
          blocks: [hero({ button_label: "Read more" }), { type: "rich_text" }],
        })

        expect(status).toBe(200)
        expect(data.entry.draft.blocks).toHaveLength(2)
      })

      it("refuses a wrong shape with every problem, and writes nothing", async () => {
        const entry = await create({ blocks: [hero({ heading: "A" })] })
        const [{ id: blockId }] = entry.draft.blocks

        const { status, data } = await post(`/${entry.id}`, {
          revision: 1,
          slug: "About us",
          extra: true,
          fields: { seo_title: 1 },
          blocks: [
            hero({ button_link: "javascript:alert(1)" }, blockId),
            { type: "carousel" },
          ],
        })

        expect(status).toBe(400)
        expect(data).toEqual({
          type: "invalid_data",
          code: "invalid_content",
          message: expect.any(String),
          errors: expect.any(Array),
        })
        expect(data.errors.map(({ path, code }) => [path, code])).toEqual([
          ["extra", "unknown_field"],
          ["slug", "invalid_slug"],
          ["fields.seo_title", "invalid_type"],
          [`blocks.${blockId}.fields.button_link`, "invalid_link"],
          ["blocks.1.type", "unknown_block"],
        ])
        expect(data.errors[0].message).toEqual(expect.any(String))
        expect((await get(`/${entry.id}`)).data.entry).toEqual(entry)
      })

      it("needs a revision", async () => {
        const { id } = await create()

        const { status, data } = await post(`/${id}`, { title: "New" })

        expect(status).toBe(400)
        expect(data.message).toContain("'revision' is required")
      })

      it("takes a page larger than Medusa's 100 KB", async () => {
        const text = "a".repeat(500 * 1024)
        const { id } = await create({ blocks: [hero({ text })] })

        const { status } = await post(`/${id}`, {
          revision: 1,
          blocks: [hero({ text })],
        })

        expect(status).toBe(200)
      })

      it("refuses a body that is nested too deeply, and logs no error", async () => {
        const { id } = await create()
        const logger = getContainer().resolve(ContainerRegistrationKeys.LOGGER)
        const logged = jest.spyOn(logger, "error")
        // As a text: the client's own walk through such a value would fail too.
        const send = async (path: string, body: object, levels: number) => {
          const deep = "[".repeat(levels) + "]".repeat(levels)
          const { status, data } = await post(
            path,
            JSON.stringify(body).replace('"deep"', deep) as unknown as object,
            { headers: { ...anna.headers, "content-type": "application/json" } }
          )
          return [status, data.message]
        }
        const tooDeep = [400, "The body is nested too deeply."]
        const fields = { text: "deep" }

        try {
          // The body and its fields are a level each.
          for (const levels of [31, 200_000]) {
            expect(await send("", { type: "page", fields }, levels)).toEqual(
              tooDeep
            )
            expect(
              await send(`/${id}`, { revision: 1, fields }, levels)
            ).toEqual(tooDeep)
          }
          // Also where Medusa's check of the body would refuse the key.
          for (const path of [`/${id}`, `/${id}/publish`]) {
            expect(await send(path, { revision: "deep" }, 40_000)).toEqual(
              tooDeep
            )
          }
          // The check of the content answers what is not as deep.
          expect(await send(`/${id}`, { revision: 1, fields }, 30)).toEqual([
            400,
            "The content has errors.",
          ])
          expect(logged).not.toHaveBeenCalled()
        } finally {
          logged.mockRestore()
        }
        expect((await get(`/${id}`)).data.entry.draft.revision).toBe(1)
      })

      it("answers 404 for an unknown entry", async () => {
        // PostgreSQL cannot take the second one.
        for (const id of ["nope", "%00"]) {
          expect((await get(`/${id}`)).status).toBe(404)
          expect((await post(`/${id}`, { revision: 1 })).status).toBe(404)
          expect((await post(`/${id}/duplicate`, {})).status).toBe(404)
        }
      })
    })

    describe("two people", () => {
      it("are told who saved when their revision is old", async () => {
        const { id } = await create({ title: "First" })
        const saved = await post(`/${id}`, { revision: 1, title: "Anna's" })

        const late = await post(`/${id}`, { revision: 1, title: "Ben's" }, ben)

        const { saved_at, saved_by } = saved.data.entry.draft
        expect(late.status).toBe(409)
        expect(late.data).toEqual({
          type: "conflict",
          code: "revision_conflict",
          message: expect.stringContaining("not saved"),
          revision: 2,
          saved_at,
          saved_by,
        })
        expect(saved_by.name).toBe("Anna Berg")
        expect((await get(`/${id}`)).data.entry).toEqual(saved.data.entry)
      })

      it("who save at once have one winner", async () => {
        const { id } = await create({ title: "First" })

        const answers = await atOnce([id], () => [
          post(`/${id}`, { revision: 1, title: "Anna's" }, anna),
          post(`/${id}`, { revision: 1, title: "Ben's" }, ben),
        ])

        expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
        const winner = answers.find(({ status }) => status === 200)!
        const loser = answers.find(({ status }) => status === 409)!
        const { draft } = winner.data.entry
        expect(loser.data).toMatchObject({
          code: "revision_conflict",
          revision: 2,
          saved_at: draft.saved_at,
          saved_by: draft.saved_by,
        })
        expect(draft.saved_by.name).toBe(
          draft.title === "Anna's" ? "Anna Berg" : "Ben"
        )
        expect((await get(`/${id}`)).data.entry.draft).toEqual(draft)
      })

      it("see no name for a save with an API key", async () => {
        const { id } = await create()
        const { result } = await createApiKeysWorkflow(getContainer()).run({
          input: {
            api_keys: [{ title: "Import", type: "secret", created_by: "test" }],
          },
        })
        const auth = { username: result[0].token, password: "" }

        const saved = await post(`/${id}`, { revision: 1 }, { auth })
        const late = await post(`/${id}`, { revision: 1 })

        expect(saved.status).toBe(200)
        expect(saved.data.entry.draft.saved_by).toBeNull()
        expect(late.status).toBe(409)
        expect(late.data.saved_by).toBeNull()
      })
    })

    describe("an entry that is live", () => {
      /** Publishing comes later, so this writes what it will leave behind. */
      const publish = async (entry: { id: string }, slug: string) => {
        await service().updateStorefrontStudioEntries({
          id: entry.id,
          title: "Live",
          slug,
          published_at: new Date("2026-12-22T10:00:00.000Z"),
        })
        for (const [number, revision] of [
          [1, 9],
          [2, 1],
        ]) {
          await service().createStorefrontStudioEntryVersions({
            entry_id: entry.id,
            status: "published",
            number,
            revision,
            title: "Live",
            slug,
            content: { title: "Live", slug, fields: {}, blocks: [] },
          })
        }
      }

      it("is changed once its draft is saved again", async () => {
        const { id } = await create()
        await publish({ id }, "about")

        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "published",
          published_at: "2026-12-22T10:00:00.000Z",
        })

        const { data } = await post(`/${id}`, { revision: 1, title: "New" })
        expect(data.entry.status).toBe("changed")
        expect((await get("")).data.entries[0].status).toBe("changed")
        const [live] = await service().listStorefrontStudioEntries({ id })
        expect(live).toMatchObject({ title: "Live", slug: "about" })
      })

      it("gives others a warning about its slug, but not itself", async () => {
        const live = await create()
        await publish(live, "about")
        const warning = {
          path: "slug",
          code: "slug_in_use",
          message: expect.any(String),
          used_by: { id: live.id, title: "Live", sales_channel_ids: null },
        }

        const own = await post(`/${live.id}`, { revision: 1, slug: "about" })
        expect(own.data.warnings).toEqual([])

        const other = await post("", { type: "page", slug: "about" })
        expect(other.status).toBe(200)
        expect(other.data.warnings).toEqual([warning])

        const again = await post(`/${other.data.entry.id}`, {
          revision: 1,
          slug: "about",
        })
        expect(again.status).toBe(200)
        expect(again.data.warnings).toEqual([warning])
      })
    })

    describe("duplicating", () => {
      it("makes a draft with new block ids and a free slug", async () => {
        const original = await create({
          title: "About us",
          slug: "about",
          fields: { seo_title: "About" },
          blocks: [hero({ heading: "A" }), { type: "rich_text" }],
        })

        const first = await post(`/${original.id}/duplicate`, {}, ben)
        const second = await post(`/${original.id}/duplicate`, {}, ben)

        expect(first.status).toBe(200)
        const { entry } = first.data
        expect(entry).toMatchObject({
          type: "page",
          product_id: null,
          collection_id: null,
          category_id: null,
          status: "draft",
          published_at: null,
          draft: {
            revision: 1,
            title: "About us (copy)",
            slug: "about-copy",
            fields: original.draft.fields,
            saved_by: { name: "Ben" },
          },
        })
        expect(second.data.entry.draft.slug).toBe("about-copy-2")

        const withoutId = ({ id: _id, ...block }) => block
        expect(entry.draft.blocks.map(withoutId)).toEqual(
          original.draft.blocks.map(withoutId)
        )
        const ids = [original, entry, second.data.entry].flatMap(({ draft }) =>
          draft.blocks.map(({ id }) => id)
        )
        expect(new Set(ids).size).toBe(6)
        expect((await get(`/${original.id}`)).data.entry).toEqual(original)
      })
    })

    describe("the list", () => {
      it("has the last saved first, without the content", async () => {
        const first = await create({ title: "First", blocks: [hero()] })
        const second = await create({ title: "Second" })
        await post(`/${first.id}`, { revision: 1, title: "First" }, ben)

        const { data } = await get("")

        expect(data).toMatchObject({ count: 2, offset: 0, limit: 20 })
        expect(data.entries.map(({ id }) => id)).toEqual([first.id, second.id])
        expect(data.entries[0]).toEqual({
          id: first.id,
          type: "page",
          product_id: null,
          collection_id: null,
          category_id: null,
          status: "draft",
          created_at: first.created_at,
          published_at: null,
          ends_at: null,
          end_refusal: null,
          scheduled: null,
          live: null,
          placements: [],
          draft: {
            revision: 2,
            title: "First",
            slug: "",
            sales_channel_ids: null,
            // Only a menu has items to count.
            item_count: null,
            fields: {},
            saved_at: expect.any(String),
            saved_by: { id: expect.any(String), name: "Ben" },
          },
          post_count: null,
          image_url: null,
          // The store has no languages.
          translation_status: [],
        })
      })

      it("can be searched, filtered and paged", async () => {
        await create({ title: "About us", slug: "about" })
        await create({ title: "100% wool", slug: "wool" })
        await create({ title: "Contact", slug: "talk-to-us" })
        const titles = async (query: string) => {
          const { data } = await get(`?${query}`)
          return [data.count, data.entries.map(({ draft }) => draft.title)]
        }

        expect(await titles("q=ABOUT")).toEqual([1, ["About us"]])
        expect(await titles("q=talk-to")).toEqual([1, ["Contact"]])
        expect(await titles("q=0%25")).toEqual([1, ["100% wool"]])
        expect(await titles("q=_")).toEqual([0, []])
        expect(await titles("type=page")).toMatchObject([3, {}])
        expect(await titles("type=post")).toEqual([0, []])
        expect(await titles("limit=1&offset=1")).toEqual([3, ["100% wool"]])
        expect(await titles("offset=9")).toEqual([3, []])
        expect((await get("?limit=101")).status).toBe(400)
        expect((await get("?q=%00")).status).toBe(400)
      })
    })

    describe("a workflow that fails later", () => {
      it("undoes a creation and a save", async () => {
        const { id } = await create({
          title: "Before",
          fields: { seo_title: "Before" },
          blocks: [hero({ heading: "A" })],
        })
        const before = (await get(`/${id}`)).data.entry

        await expect(
          failingChangesWorkflow(getContainer()).run({
            input: {
              create: { type: "page", content: {}, user_id: null },
              save: { id, revision: 1, content: {}, user_id: null },
            },
          })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(await service().listStorefrontStudioEntries()).toMatchObject([
          { id },
        ])
        expect(
          await service().listStorefrontStudioEntryVersions()
        ).toHaveLength(1)
        // The undone save was revision 2. Someone who read it must not be able
        // to save over what comes later, so the number is not used again.
        const after = (await get(`/${id}`)).data.entry
        expect(after).toEqual({
          ...before,
          draft: { ...before.draft, revision: 3, saved_at: expect.any(String) },
        })
        const late = await post(`/${id}`, { revision: 2, title: "Late" }, ben)
        expect(late.status).toBe(409)
      })

      it("leaves a draft alone that was saved again or deleted", async () => {
        const { id } = await create({ title: "Newer" })
        const undo = (entry_id: string) =>
          service().undoSaveDraft({
            entry_id,
            saved_revision: 7,
            content: { title: "Older", slug: "", fields: {}, blocks: [] },
            updated_by: null,
          })

        await undo("deleted")
        await undo(id)

        expect((await get(`/${id}`)).data.entry.draft).toMatchObject({
          revision: 1,
          title: "Newer",
        })
      })

      it("undoes a creation in every table, also after a publish", async () => {
        const { id } = await create({ title: "Published in between" })
        const other = await create({ title: "Other" })
        for (const entry_id of [id, other.id]) {
          await service().createStorefrontStudioPages({ entry_id })
          await service().createStorefrontStudioProductDescriptions({
            entry_id,
            description: "",
          })
          await service().createStorefrontStudioCollectionContents({ entry_id })
          await service().createStorefrontStudioCategoryContents({ entry_id })
          await service().createStorefrontStudioSettings({
            entry_id,
            site_name: "",
          })
          await service().createStorefrontStudioMenus({ entry_id })
          await service().createStorefrontStudioPosts({ entry_id })
          await service().createStorefrontStudioPostInCategories({
            entry_id,
            category_id: entry_id,
            rank: 0,
          })
          await service().createStorefrontStudioPostCategories({ entry_id })
          await service().createStorefrontStudioRichTexts({
            entry_id,
            rank: 0,
            content: "",
          })
          await service().createStorefrontStudioEntryLocales({
            entry_id,
            locale: "lv-LV",
          })
          await service().createStorefrontStudioEntryChannels({
            entry_id,
            sales_channel_id: "sc_1",
          })
          await service().createStorefrontStudioOldAddresses({
            entry_id,
            locale: null,
            slug: `old-${entry_id}`,
            stopped_at: new Date(),
          })
          await service().createStorefrontStudioImageUsages({
            entry_id,
            image_id: "image_1",
            version_id: `version_of_${entry_id}`,
          })
          // The tables of the other blocks and of items, with the columns that
          // they need.
          for (const [table, columns] of [
            ["social_link", ["link"]],
            ["menu_item", ["label", "link"]],
            ["hero", ["heading"]],
            ["product_grid", []],
            [
              "product_in_entry",
              ["reference", "reference_id", "field", "product_id"],
            ],
            ["image_with_text", ["image", "heading", "text"]],
            ["faq", []],
            ["faq_item", ["block_id", "question", "answer"]],
            ["contact_form", ["heading", "success_message"]],
            ["call_to_action", ["heading", "button_label", "button_link"]],
          ] as const) {
            const names = columns.map((name) => `, ${name}`).join("")
            const values = columns.map((name) =>
              // Unique in its place.
              name === "reference_id" ? `, '${entry_id}'` : ", ''"
            )
            await dbConnection.raw(
              `insert into storefront_studio_${table} (id, entry_id, rank${names})
               values (?, ?, 1${values.join("")})`,
              [`${table}_${entry_id}`, entry_id]
            )
          }
        }

        // Only the other one: an entry with a placement is not deleted.
        await service().createStorefrontStudioPlacements({
          entry_id: other.id,
          role: "homepage",
          sales_channel_id: null,
        })

        await service().removeCreatedEntry(id)

        const { rows: tables } = await dbConnection.raw(
          `select table_name as name from information_schema.columns
           where table_schema = 'public' and column_name = 'entry_id'
             and starts_with(table_name, 'storefront_studio_')
             -- What visitors sent stays: see content-forms.spec.ts.
             and table_name <> 'storefront_studio_form_submission'`
        )
        expect(tables).toHaveLength(27)
        for (const { name } of tables) {
          const { rows } = await dbConnection.raw(
            "select entry_id from ??",
            [name]
          )
          expect({ name, rows }).toEqual({
            name,
            rows: [{ entry_id: other.id }],
          })
        }
        expect(await service().listStorefrontStudioEntries()).toMatchObject([
          { id: other.id },
        ])
      })
    })
  },
})
