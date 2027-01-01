import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import fillOldAddresses from "medusa-plugin-storefront-studio/migration-scripts/storefront-studio-old-addresses"
import {
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-old-addresses",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-old-addresses",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

const failingUnpublishWorkflow = createWorkflow(
  "failing-unpublish-old-addresses",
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
    type Slugs = Record<string, string>
    let admin: { headers: Record<string, string> }

    const post = async (path: string, body: object = {}): Promise<Row> =>
      (await api.post(`${URL}${path}`, body, admin)).data
    const get = async (path: string): Promise<Row> =>
      (await api.get(`${URL}${path}`, admin)).data

    /** The content of a page with an address in each of these languages. */
    const page = (slug: string, slugs: Slugs = {}, body: object = {}) => ({
      title: slug,
      slug,
      translations: Object.fromEntries(
        Object.entries(slugs).map(([locale, slug]) => [locale, { slug }])
      ),
      ...body,
    })
    const create = async (content: object): Promise<string> =>
      (await post("", { type: "page", ...content })).entry.id
    const publish = async (id: string): Promise<Row> => {
      const { revision } = (await get(`/${id}`)).entry.draft
      return (await post(`/${id}/publish`, { revision })).entry
    }
    const createLive = async (content: object): Promise<string> => {
      const id = await create(content)
      await publish(id)
      return id
    }
    const save = async (id: string, content: object) => {
      const { revision } = (await get(`/${id}`)).entry.draft
      await post(`/${id}`, { revision, ...content })
    }
    /** Changes a live page. */
    const change = async (id: string, content: object): Promise<Row> => {
      await save(id, content)
      return await publish(id)
    }

    const asTexts = ({ old_addresses }: Row): string[] =>
      old_addresses.map(({ locale, slug }: Row) =>
        locale === null ? slug : `${locale} ${slug}`
      )
    /** The old addresses of a page, the last one first. */
    const oldOf = async (id: string) => asTexts((await get(`/${id}`)).entry)
    const rows = async (): Promise<Row[]> =>
      (
        await dbConnection.raw(
          `select entry_id, locale, slug from storefront_studio_old_address
           order by entry_id, locale nulls first, slug`
        )
      ).rows

    beforeEach(async () => {
      meanwhile = async () => undefined
      const container = getContainer()
      const email = "anna@example.com"
      const password = "supersecret"
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } })
      await createUserAccountWorkflow(container).run({
        input: { authIdentityId: authIdentity!.id, userData: { email } },
      })
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      })
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: ["de-DE", "fr-FR"].map((locale_code) => ({
          locale_code,
        })),
      })
    })

    describe("the old addresses of a page", () => {
      it("are those that a publish changed, the last one first", async () => {
        const id = await createLive(page("about", { "de-DE": "ueber" }))
        expect(await oldOf(id)).toEqual([])

        await save(id, page("about-us", { "de-DE": "ueber" }))
        // Nothing changes until the publish.
        expect(await oldOf(id)).toEqual([])
        const published = await publish(id)
        expect(published.old_addresses).toEqual([
          { locale: null, slug: "about", stopped_at: published.published_at },
        ])

        await change(id, page("team", { "de-DE": "wir" }))
        expect(await oldOf(id)).toEqual(["about-us", "de-DE ueber", "about"])
      })

      it("leave out one that is used again", async () => {
        const id = await createLive(page("about"))
        await change(id, page("about-us"))

        await change(id, page("about"))

        expect(await oldOf(id)).toEqual(["about-us"])
      })

      it("have that of a language that begins or stops to follow the original", async () => {
        const id = await createLive(page("about"))

        await change(id, page("about", { "de-DE": "ueber" }))
        expect(await oldOf(id)).toEqual(["de-DE about"])

        await change(id, page("about"))
        expect(await oldOf(id)).toEqual(["de-DE ueber"])
      })

      it("have all of them once it is offline, until it is back", async () => {
        const id = await createLive(page("about", { "de-DE": "ueber" }))

        const { entry } = await post(`/${id}/unpublish`)
        expect(asTexts(entry)).toEqual(["about", "de-DE ueber"])
        // It is offline already.
        await post(`/${id}/unpublish`)
        expect(await oldOf(id)).toEqual(["about", "de-DE ueber"])

        await change(id, page("about", { "de-DE": "wir" }))
        expect(await oldOf(id)).toEqual(["de-DE ueber"])
      })

      it("are not copied, and go with the page", async () => {
        const id = await createLive(page("about"))
        await change(id, page("team"))

        const { entry: copy } = await post(`/${id}/duplicate`)
        expect(copy.old_addresses).toEqual([])

        await api.delete(`${URL}/${id}`, admin)
        expect(await rows()).toEqual([])
      })
    })

    describe("a later step that fails", () => {
      const fail = async (workflow: any, input: object) => {
        await expect(
          workflow(getContainer()).run({ input })
        ).rejects.toMatchObject({ message: "A later step" })
      }
      const failToPublish = async (id: string) => {
        const { revision } = (await get(`/${id}`)).entry.draft
        await fail(failingPublishWorkflow, { id, revision, user_id: null })
      }

      it("puts them back", async () => {
        const id = await createLive(page("one"))
        await change(id, page("two"))
        await save(id, page("one"))
        const before = (await get(`/${id}`)).entry.old_addresses
        let between: string[] = []
        meanwhile = async () => {
          between = await oldOf(id)
        }

        await failToPublish(id)
        expect(between).toEqual(["two"])
        expect((await get(`/${id}`)).entry.old_addresses).toEqual(before)

        await fail(failingUnpublishWorkflow, { id })
        expect(between).toEqual(["two", "one"])
        expect((await get(`/${id}`)).entry.old_addresses).toEqual(before)
      })

      it("adds the one that another page took in the meantime", async () => {
        const id = await createLive(page("one"))
        await change(id, page("two"))
        await save(id, page("three"))
        const other = await create(page("two"))
        meanwhile = async () => await publish(other)

        await failToPublish(id)

        expect((await get(`/${id}`)).entry.status).toBe("draft")
        // Visitors never knew `three`.
        expect(await oldOf(id)).toEqual(["two", "one"])
      })
    })

    describe("the script for older pages", () => {
      const run = () => fillOldAddresses({ container: getContainer() })

      it("finds what the publishes before it have left, also twice", async () => {
        const id = await createLive(page("one", { "de-DE": "eins" }))
        await change(id, page("two", { "de-DE": "eins" }))
        await change(id, page("three", { "fr-FR": "trois" }))
        await change(id, page("one"))
        const offline = await createLive(page("gone", { "de-DE": "weg" }))
        await post(`/${offline}/unpublish`)
        await create(page("never"))
        const expected = await rows()
        expect(expected.length).toBeGreaterThan(4)
        // As it was stored before there were translations.
        const old = await createLive(page("old"))
        await change(old, page("new"))
        await dbConnection.raw(
          `update storefront_studio_entry_version
           set content = content - 'translations' where entry_id = ?`,
          [old]
        )
        const all = await rows()
        await dbConnection.raw("delete from storefront_studio_old_address")

        await run()
        expect(await rows()).toEqual(all)
        await run()
        expect(await rows()).toEqual(all)
      })

      it("adds to what is there, and changes nothing of it", async () => {
        const id = await createLive(page("one"))
        await change(id, page("two"))
        await change(id, page("three"))
        await dbConnection.raw(
          "delete from storefront_studio_old_address where slug = 'one'"
        )
        const [two] = (await get(`/${id}`)).entry.old_addresses

        await run()

        const found = (await get(`/${id}`)).entry.old_addresses
        expect(found).toEqual([
          two,
          { locale: null, slug: "one", stopped_at: expect.any(String) },
        ])
        expect(found[1].stopped_at < two.stopped_at).toBe(true)
      })

      it("goes on until every page is done", async () => {
        await dbConnection.raw(
          `insert into storefront_studio_entry (id, type)
           select 'entry_' || n, 'page' from generate_series(1, 230) n`
        )
        await dbConnection.raw(
          `insert into storefront_studio_entry_version
             (id, entry_id, status, number, revision, title, slug, content)
           select 'version_' || n, 'entry_' || n, 'published', 1, 1, 'Page',
             'page-' || n, '{"title":"Page","fields":{},"blocks":[]}'
           from generate_series(1, 230) n`
        )

        await run()

        expect(await rows()).toHaveLength(230)
      })
    })
  },
})
