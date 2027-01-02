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
import { STOREFRONT_STUDIO_MODULE } from "medusa-plugin-storefront-studio/modules/storefront-studio"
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
        // An old original counts in every language until then.
        expect(await oldOf(id)).toEqual(["de-DE about", "de-DE ueber"])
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

    it("that cannot be read do not make a publish fail", async () => {
      const id = await createLive(page("about"))
      await save(id, page("team"))
      const service = getContainer().resolve(STOREFRONT_STUDIO_MODULE) as any
      const broken = jest
        .spyOn(Object.getPrototypeOf(service), "listOldAddresses")
        .mockRejectedValue(new Error("No connection"))
      try {
        expect((await post(`/${id}/publish`, { revision: 2 })).entry).toMatchObject(
          { live: { slug: "team" }, old_addresses: null }
        )
      } finally {
        broken.mockRestore()
      }
      expect(await oldOf(id)).toEqual(["about"])
    })

    it("of the original still counts in a language when it is used again", async () => {
      const id = await createLive(page("about"))
      await change(id, page("about-us", { "de-DE": "ueber" }))
      await change(id, page("about", { "de-DE": "ueber" }))

      expect(await oldOf(id)).toEqual(["about-us", "de-DE about"])
    })

    describe("GET /store/content/redirects/:type/:slug", () => {
      let webshop: string
      let outlet: string
      /** The headers of a storefront with these channels. */
      const keyFor = async (...channels: string[]) => {
        const container = getContainer()
        const { result } = await createApiKeysWorkflow(container).run({
          input: {
            api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
          },
        })
        await linkSalesChannelsToApiKeyWorkflow(container).run({
          input: { id: result[0].id, add: channels },
        })
        return { "x-publishable-api-key": result[0].token }
      }
      let key: Record<string, string>

      beforeEach(async () => {
        const { result } = await createSalesChannelsWorkflow(
          getContainer()
        ).run({
          input: {
            salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }],
          },
        })
        ;[webshop, outlet] = result.map(({ id }) => id)
        key = await keyFor(webshop)
      })

      const ask = async (path: string, headers = key): Promise<Row> =>
        await api
          .get(`/store/content/redirects/${path}`, { headers })
          .catch(({ response }: Row) => response)
      /** Where an old address of a page leads, or the status without one. */
      const leads = async (path: string, headers = key) => {
        const { status, data } = await ask(`page/${path}`, headers)
        return status === 200 ? data.redirect.url : status
      }

      it("leads from every old address to the one of now", async () => {
        const id = await createLive(page("one"))
        expect(await leads("one")).toBe(404)
        await change(id, page("two"))
        await change(id, page("three"))

        expect((await ask("page/one")).data).toEqual({
          redirect: { url: "/three" },
        })
        expect(await leads("two")).toBe("/three")

        await change(id, page("one"))
        expect(await leads("one")).toBe(404)
        expect(await leads("two")).toBe("/one")
      })

      it("has the answer of every other route when there is nothing", async () => {
        const nothing = {
          type: "not_found",
          message: "There is no published content at this address.",
        }
        for (const path of [
          "page/nothing",
          "page/%00",
          "nothing/one",
          "%00/one",
          "product/one",
          "settings/one",
        ]) {
          const { status, data } = await ask(path)
          expect({ path, status, data }).toEqual({
            path,
            status: 404,
            data: nothing,
          })
        }
        expect((await ask("page/one?unknown=1")).status).toBe(400)
      })

      it("leads to the storefront's own address for its homepage", async () => {
        const id = await createLive(page("home"))
        await change(id, page("start"))
        await api.post(
          "/admin/content/placements",
          { role: "homepage", entry_id: id, sales_channel_id: null },
          admin
        )

        expect(await leads("home")).toBe("/")
      })

      it("leads to nothing that is offline, and again when it is back", async () => {
        const id = await createLive(page("one"))
        await change(id, page("two"))
        await post(`/${id}/unpublish`)
        expect([await leads("one"), await leads("two")]).toEqual([404, 404])

        await change(id, page("three"))
        expect([await leads("one"), await leads("two")]).toEqual([
          "/three",
          "/three",
        ])
      })

      it("has an old original in every language, and another only there", async () => {
        const id = await createLive(page("about", { "de-DE": "ueber" }))
        await change(id, page("about-us", { "de-DE": "wir" }))

        expect(await leads("about")).toBe("/about-us")
        expect(await leads("about?locale=fr-FR")).toBe("/about-us")
        expect(await leads("about?locale=de-DE")).toBe("/wir")
        expect(await leads("ueber?locale=de-DE")).toBe("/wir")
        expect(await leads("ueber?locale=fr-FR")).toBe(404)
        expect(await leads("ueber")).toBe(404)

        // Off in a language.
        await change(id, {
          ...page("about-us"),
          translations: { "de-DE": { slug: "wir", is_enabled: false } },
        })
        expect(await leads("ueber?locale=de-DE")).toBe(404)
        expect(await leads("about?locale=de-DE")).toBe(404)
        expect(await leads("about")).toBe("/about-us")
      })

      it("leaves an address to the page that has it now", async () => {
        const first = await createLive(page("about"))
        await change(first, page("first"))
        const second = await createLive(page("about"))
        expect(await leads("about")).toBe(404)

        // Both had it, and the second left it last.
        await change(second, page("second"))
        expect(await leads("about")).toBe("/second")

        await post(`/${second}/unpublish`)
        expect(await leads("about")).toBe("/first")
      })

      it("passes over a page that is off in the language", async () => {
        const first = await createLive(page("about"))
        await change(first, page("first"))
        const second = await createLive(page("about"))
        await change(second, {
          ...page("second"),
          translations: { "de-DE": { is_enabled: false } },
        })

        expect(await leads("about")).toBe("/second")
        expect(await leads("about?locale=de-DE")).toBe("/first")
      })

      it("leads only to what the sales channel has", async () => {
        const inChannel = (slug: string, channel: string) =>
          page(slug, {}, { sales_channel_ids: [channel] })
        const first = await createLive(inChannel("about", webshop))
        await change(first, inChannel("web", webshop))
        const second = await createLive(inChannel("about", outlet))
        const both = await keyFor(webshop, outlet)
        const inOutlet = await keyFor(outlet)

        // The other channel's page is not in the way.
        expect(await leads("about")).toBe("/web")
        expect(await leads("about", both)).toBe(404)
        expect(await leads(`about?sales_channel_id=${webshop}`, both)).toBe(
          "/web"
        )

        await change(second, inChannel("out", outlet))
        expect(await leads("about", inOutlet)).toBe("/out")
        expect(await leads("about", both)).toBe("/out")
        expect(await leads("about")).toBe("/web")
      })
    })

    describe("an address with slashes", () => {
      it("is published, read, left, copied and refused like any other", async () => {
        const id = await createLive(page("about/team", { "de-DE": "wir/team" }))
        const key = await getContainer()
          .resolve(Modules.API_KEY)
          .listApiKeys({ type: "publishable" })
        const headers = { "x-publishable-api-key": key[0].token }
        const read = async (path: string) =>
          (
            await api
              .get(`/store/content/${path}`, { headers })
              .catch(({ response }: Row) => response)
          ).data
        expect((await read("entries/page/about%2Fteam")).entry).toMatchObject({
          id,
          slug: "about/team",
          alternates: [
            { slug: "about/team" },
            { locale: "de-DE", slug: "wir/team" },
            { locale: "fr-FR", slug: "about/team" },
          ],
        })
        const german = await read("entries/page/wir%2Fteam?locale=de-DE")
        expect(german.entry.id).toBe(id)
        // It is one address, not a page below another.
        expect((await read("entries/page/about")).type).toBe("not_found")

        const { entry: copy } = await post(`/${id}/duplicate`)
        expect(copy.draft.slug).toBe("about/team-copy")

        await change(id, page("team"))
        expect(await read("redirects/page/about%2Fteam")).toEqual({
          redirect: { url: "/team" },
        })
        const { response } = await post("", {
          type: "page",
          slug: "about//team",
        }).catch((error) => error)
        expect(response.data.errors).toMatchObject([
          { path: "slug", code: "invalid_slug" },
        ])
      })

      it("is warned of where the storefront has something else, and can be published", async () => {
        const content = page("products/towel", { "de-DE": "collections/tuch" })
        const { entry, warnings } = await post("", { type: "page", ...content })
        expect(warnings.map(({ path, code }: Row) => `${path} ${code}`)).toEqual([
          "slug hidden_address",
          "translations.de-DE.slug hidden_address",
        ])
        expect((await publish(entry.id)).live.slug).toBe("products/towel")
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
             (id, entry_id, status, number, revision, title, slug, entry_ids, block_ids, content)
           select 'version_' || n, 'entry_' || n, 'published', 1, 1, 'Page',
             'page-' || n, '{}', '{}', '{"title":"Page","fields":{},"blocks":[]}'
           from generate_series(1, 230) n`
        )

        await run()

        expect(await rows()).toHaveLength(230)
      })
    })
  },
})
