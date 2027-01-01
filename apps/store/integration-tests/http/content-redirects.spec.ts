import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createProductsWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  deleteSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  RedirectEvents,
  storefrontStudioCreateRedirectsWorkflow,
  storefrontStudioDeleteRedirectsWorkflow,
  storefrontStudioUpdateRedirectsWorkflow,
  type CreateRedirectsWorkflowInput,
  type DeleteRedirectsWorkflowInput,
  type UpdateRedirectsWorkflowInput,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const REDIRECTS = "/admin/content/redirects"

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-redirects",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingCreateWorkflow = createWorkflow(
  "failing-create-redirects",
  function (input: CreateRedirectsWorkflowInput) {
    const created = storefrontStudioCreateRedirectsWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(created)
  }
)

const failingUpdateWorkflow = createWorkflow(
  "failing-update-redirects",
  function (input: UpdateRedirectsWorkflowInput) {
    const updated = storefrontStudioUpdateRedirectsWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(updated)
  }
)

const failingDeleteWorkflow = createWorkflow(
  "failing-delete-redirects",
  function (input: DeleteRedirectsWorkflowInput) {
    const deleted = storefrontStudioDeleteRedirectsWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(deleted)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    /** The ids of two sales channels. */
    let webshop: string
    let outlet: string
    /** The headers of a storefront of the first. */
    let key: Record<string, string>
    let events: string[]

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, config: object = admin) =>
      await api.get(path, config).catch(({ response }: Row) => response)
    const post = async (path: string, body: object = {}) =>
      await api.post(path, body, admin).catch(({ response }: Row) => response)
    const remove = async (path: string) =>
      await api.delete(path, admin).catch(({ response }: Row) => response)

    const add = async (path: string, to: string | object): Promise<Row> => {
      const body = typeof to === "string" ? { url: to } : to
      const { status, data } = await post(REDIRECTS, { path, ...body })
      expect({ status, data }).toMatchObject({ status: 200 })
      return data.redirect
    }
    /** What is wrong with a redirect, by the key and the code. */
    const refused = async (body: object, path = REDIRECTS) => {
      const { status, data } = await post(path, body)
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_redirects",
      })
      return data.errors.map(({ path, code }: Row) => `${path} ${code}`)
    }
    const all = async (): Promise<string[]> =>
      (await get(`${REDIRECTS}?order=path`)).data.redirects.map(
        ({ path, url }: Row) => `${path} ${url}`
      )

    const createPage = async (slug: string, body: object = {}) => {
      const { data } = await post(ENTRIES, {
        type: "page",
        title: slug,
        slug,
        ...body,
      })
      return data.entry.id as string
    }
    const publish = async (id: string, change?: object) => {
      let { revision } = (await get(`${ENTRIES}/${id}`)).data.entry.draft
      if (change) {
        await post(`${ENTRIES}/${id}`, { revision, title: "Page", ...change })
        revision += 1
      }
      expect((await post(`${ENTRIES}/${id}/publish`, { revision })).status).toBe(
        200
      )
    }
    const createLivePage = async (slug: string, body: object = {}) => {
      const id = await createPage(slug, body)
      await publish(id)
      return id
    }
    const createProduct = async (handle: string, status: ProductStatus) => {
      const { result } = await createProductsWorkflow(getContainer()).run({
        input: {
          products: [
            {
              title: handle,
              handle,
              status,
              options: [{ title: "Size", values: ["S"] }],
              sales_channels: [{ id: webshop }],
            },
          ],
        },
      })
      return result[0].id
    }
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

    beforeAll(() => {
      const bus = getContainer().resolve(Modules.EVENT_BUS)
      for (const name of Object.values(RedirectEvents)) {
        bus.subscribe(
          name,
          async ({ data }: Row) => {
            events.push(`${name.split(".").at(-1)} ${data.id}`)
          },
          { subscriberId: `test-${name}` }
        )
      }
    })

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

      const { result } = await createSalesChannelsWorkflow(container).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      ;[webshop, outlet] = result.map(({ id }) => id)
      key = await keyFor(webshop)

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: [{ locale_code: "de-DE" }],
      })

      events = []
    })

    describe("the admin routes", () => {
      it("add, change, return and delete a redirect", async () => {
        const redirect = await add(" /shop/towel.html/?id=12 ", "/towels")
        expect(redirect).toEqual({
          id: expect.stringMatching(/^sfredirect_/),
          path: "/shop/towel.html?id=12",
          reference: null,
          reference_id: null,
          url: "/towels",
          sales_channel_id: null,
          created_at: expect.any(String),
          updated_at: expect.any(String),
        })
        const one = `${REDIRECTS}/${redirect.id}`
        expect((await get(one)).data).toEqual({ redirect })

        const page = await createPage("about")
        const { data } = await post(one, {
          reference: "page",
          reference_id: page,
        })
        // A target takes the place of the address, and the rest stays.
        expect(data.redirect).toEqual({
          ...redirect,
          reference: "page",
          reference_id: page,
          url: null,
          updated_at: expect.any(String),
        })
        await post(one, { path: "/other", sales_channel_id: webshop })
        expect((await get(one)).data.redirect).toMatchObject({
          path: "/other",
          reference_id: page,
          sales_channel_id: webshop,
        })
        await post(one, { url: "/towels" })
        expect((await get(one)).data.redirect).toMatchObject({
          reference: null,
          reference_id: null,
          url: "/towels",
        })

        expect((await remove(one)).data).toEqual({
          id: redirect.id,
          object: "redirect",
          deleted: true,
        })
        expect((await get(one)).status).toBe(404)
        expect(events).toEqual([
          `created ${redirect.id}`,
          ...Array(3).fill(`updated ${redirect.id}`),
          `deleted ${redirect.id}`,
        ])
      })

      it("list, search, filter and sort", async () => {
        await add("/b", "/über-uns")
        await add("/a?x=1", "/two")
        await add("/c_1", { url: "/three", sales_channel_id: webshop })
        const paths = async (query: string) => {
          const { data } = await get(`${REDIRECTS}?${query}`)
          return data.redirects.map(({ path }: Row) => path)
        }

        expect(await paths("")).toEqual(["/c_1", "/a?x=1", "/b"])
        expect(await paths("order=path")).toEqual(["/a?x=1", "/b", "/c_1"])
        expect(await paths("order=-path&limit=1&offset=1")).toEqual(["/b"])
        expect(await paths("q=a%3Fx")).toEqual(["/a?x=1"])
        expect(await paths("q=_")).toEqual(["/c_1"])
        expect(await paths(`q=${encodeURIComponent("Über")}`)).toEqual(["/b"])
        expect(await paths(`sales_channel_id=${webshop}`)).toEqual(["/c_1"])
        expect((await get(`${REDIRECTS}?limit=1`)).data).toMatchObject({
          count: 3,
          offset: 0,
          limit: 1,
        })
        expect((await get(`${REDIRECTS}?order=url`)).status).toBe(400)
      })

      it("answer 404 for one that is not there", async () => {
        for (const id of ["sfredirect_1", "%00"]) {
          expect((await get(`${REDIRECTS}/${id}`)).status).toBe(404)
          expect((await remove(`${REDIRECTS}/${id}`)).status).toBe(404)
          expect((await post(`${REDIRECTS}/${id}`, { url: "/a" })).status).toBe(
            404
          )
        }
        expect((await get(REDIRECTS, {})).status).toBe(401)
      })

      it("refuse what cannot work, with all problems at once", async () => {
        expect(
          await refused({ path: "about", url: "", sales_channel_id: "sc_1" })
        ).toEqual([
          "path invalid_address",
          "url required",
          "sales_channel_id unknown_channel",
        ])
        for (const path of ["/", "/?p=1", "//a", "/a#b", `/${"ä".repeat(1000)}`]) {
          expect(await refused({ path, url: "/x" })).toEqual([
            "path invalid_address",
          ])
        }
        for (const url of ["about", "mailto:a@example.com", "//evil.com", "/\0"]) {
          expect(await refused({ path: "/a", url })).toEqual(["url invalid_link"])
        }
        const both = { url: "/x", reference: "page", reference_id: "1" }
        expect(await refused({ path: "/a", ...both })).toEqual([
          "url invalid_link",
        ])
        expect(await refused({ path: "/a", reference: "page" })).toEqual([
          "reference_id required",
        ])
        for (const [reference, reference_id, problem] of [
          ["page", "sfentry_1", "reference_id unknown_page"],
          ["product", "prod_1", "reference_id unknown_product"],
          ["nothing", "sfentry_1", "reference_id unknown_entry"],
          ["nothing", "1", "reference invalid_link"],
          ["page", "\0", "reference invalid_link"],
        ]) {
          expect(
            await refused({ path: "/a", reference, reference_id })
          ).toEqual([problem])
        }
        expect((await post(REDIRECTS, { url: "/x" })).status).toBe(400)
        expect((await post(REDIRECTS, { path: "/a", to: "/x" })).status).toBe(
          400
        )
        const { id } = await add("/a", "/b")
        expect(
          await refused({ path: "b", url: null }, `${REDIRECTS}/${id}`)
        ).toEqual(["path invalid_address", "url required"])
        expect(await all()).toEqual(["/a /b"])
      })

      it("keep one redirect for an address in a channel", async () => {
        const { id } = await add("/a", "/x")
        expect(await refused({ path: "/a/", url: "/y" })).toEqual([
          "path address_in_use",
        ])
        const own = { url: "/y", sales_channel_id: webshop }
        await add("/a", own)
        expect(await refused({ path: "/a", ...own })).toEqual([
          "path address_in_use",
        ])
        await add("/a", { ...own, sales_channel_id: outlet })
        expect(
          await refused({ sales_channel_id: outlet }, `${REDIRECTS}/${id}`)
        ).toEqual(["path address_in_use"])
      })

      it("refuse a circle, also one that two requests would make", async () => {
        await add("/b", "/c")
        const { id } = await add("/c", "/d")
        expect(await refused({ path: "/d", url: "/b" })).toEqual(["url circle"])
        expect(
          await refused({ url: "/b?x=1" }, `${REDIRECTS}/${id}`)
        ).toEqual(["url circle"])

        const answers = await Promise.all([
          post(REDIRECTS, { path: "/one", url: "/two" }),
          post(REDIRECTS, { path: "/two", url: "/one" }),
        ])
        expect(answers.map(({ status }) => status).sort()).toEqual([200, 400])
      })
    })

    it("a channel's own redirects go with it, and the others stay", async () => {
      await add("/a", "/x")
      await add("/a", { url: "/y", sales_channel_id: webshop })
      const own = await add("/b", { url: "/y", sales_channel_id: outlet })

      await deleteSalesChannelsWorkflow(getContainer()).run({
        input: { ids: [outlet] },
      })

      // The subscriber runs after the workflow.
      for (let tries = 0; tries < 50 && (await all()).length > 2; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      expect(await all()).toEqual(["/a /x", "/a /y"])
      expect(events).toContain(`deleted ${own.id}`)
    })

    describe("when a later step fails", () => {
      const run = async (workflow: any, input: object) => {
        const { errors } = await workflow(getContainer()).run({
          input,
          throwOnError: false,
        })
        expect(errors[0].error.message).toBe("A later step")
      }

      it("takes back what was added, all or none", async () => {
        await run(failingCreateWorkflow, {
          redirects: [
            { path: "/a", url: "/x" },
            { path: "/b", url: "/y" },
          ],
        })
        expect(await all()).toEqual([])

        const { errors } = await storefrontStudioCreateRedirectsWorkflow(
          getContainer()
        ).run({
          input: {
            redirects: [
              { path: "/a", url: "/x" },
              { path: "b", url: "/y" },
            ],
          },
          throwOnError: false,
        })
        expect((errors[0].error as unknown as Row).errors).toEqual([
          expect.objectContaining({ index: 1, code: "invalid_address" }),
        ])
        expect(await all()).toEqual([])
      })

      it("puts back what was changed or deleted", async () => {
        const redirect = await add("/a", "/x")

        await run(failingUpdateWorkflow, {
          redirects: [{ id: redirect.id, path: "/b", url: "/y" }],
        })
        expect((await get(`${REDIRECTS}/${redirect.id}`)).data.redirect).toEqual(
          { ...redirect, updated_at: expect.any(String) }
        )

        await run(failingDeleteWorkflow, { ids: [redirect.id] })
        expect((await get(`${REDIRECTS}/${redirect.id}`)).data.redirect).toEqual(
          { ...redirect, updated_at: expect.any(String) }
        )
      })

      it("leaves alone what was changed since, and what has no place", async () => {
        const { id } = await add("/a", "/x")
        meanwhile = () => post(`${REDIRECTS}/${id}`, { url: "/z" })
        await run(failingUpdateWorkflow, { redirects: [{ id, url: "/y" }] })
        expect(await all()).toEqual(["/a /z"])

        meanwhile = () => add("/a", "/new")
        await run(failingDeleteWorkflow, { ids: [id] })
        expect(await all()).toEqual(["/a /new"])

        // It would make a circle now.
        const back = await add("/c", "/d")
        meanwhile = () => add("/d", "/c")
        await run(failingDeleteWorkflow, { ids: [back.id] })
        expect(await all()).toEqual(["/a /new", "/d /c"])
        await remove(
          `${REDIRECTS}/${(await get(`${REDIRECTS}?q=/d`)).data.redirects[0].id}`
        )

        meanwhile = async () => {
          const { data } = await get(`${REDIRECTS}?q=/n1`)
          await post(`${REDIRECTS}/${data.redirects[0].id}`, { url: "/mine" })
        }
        await run(failingCreateWorkflow, {
          redirects: [
            { path: "/n1", url: "/x" },
            { path: "/n2", url: "/x" },
          ],
        })
        expect(await all()).toEqual(["/a /new", "/n1 /mine"])
      })
    })

    describe("GET /store/content/redirects", () => {
      const ask = async (path: string, headers = key, more: object = {}) =>
        await get(
          `/store/content/redirects?${new URLSearchParams({ path, ...more })}`,
          { headers }
        )
      /** Where an address leads, or the status without one. */
      const leads = async (...asked: Parameters<typeof ask>) => {
        const { status, data } = await ask(...asked)
        return status === 200 ? data.redirect.url : status
      }

      it("leads from a typed address to a typed one, as it is", async () => {
        await add("/shop/towel.html?id=12", "https://example.com/towels?a=1#top")

        expect((await ask("/shop/towel.html?utm=x&id=12")).data).toEqual({
          redirect: { url: "https://example.com/towels?a=1#top", is_typed: true },
        })
        expect(await leads("/shop/towel.html?id=13")).toBe(404)
        expect(await leads("/shop/towel.html")).toBe(404)
      })

      it("gives an address as a header can have it", async () => {
        await add("/a", "/par-mūms?q=ä b")
        await add("/b", "https://example.com/каталог")

        expect(await leads("/a")).toBe("/par-m%C5%ABms?q=%C3%A4%20b")
        expect(await leads("/b")).toBe(
          `https://example.com/${encodeURIComponent("каталог")}`
        )
      })

      it("has the answer of every other route when there is nothing", async () => {
        for (const path of ["/nothing", "/", "", "about", "/%00", "/\0", "/%ff"]) {
          const { status, data } = await ask(path)
          expect({ path, status, data }).toEqual({
            path,
            status: 404,
            data: {
              type: "not_found",
              message: "There is no published content at this address.",
            },
          })
        }
        const config = { headers: key }
        const route = "/store/content/redirects"
        expect((await get(route, config)).status).toBe(400)
        expect((await get(`${route}?path=/a&other=1`, config)).status).toBe(400)
        expect((await get(`${route}?path=/a`, {})).status).toBe(400)
      })

      it("leads to where a target is now, in the language", async () => {
        const page = await createLivePage("about", {
          translations: { "de-DE": { slug: "ueber" } },
        })
        await add("/alt.html", { reference: "page", reference_id: page })

        expect((await ask("/alt.html")).data).toEqual({
          redirect: { url: "/about", is_typed: false },
        })
        expect(await leads("/alt.html", key, { locale: "de-DE" })).toBe("/ueber")
        await publish(page, { slug: "team" })
        expect(await leads("/alt.html")).toBe("/team")

        await post(`${ENTRIES}/${page}/unpublish`)
        expect(await leads("/alt.html")).toBe(404)
      })

      it("leads to a product that visitors can see, but not to itself", async () => {
        const towel = await createProduct("towel", ProductStatus.PUBLISHED)
        const draft = await createProduct("draft", ProductStatus.DRAFT)
        const to = (reference_id: string) => ({
          reference: "product",
          reference_id,
        })
        await add("/a", to(towel))
        await add("/b", to(draft))
        await add("/products/towel?old=1", to(towel))

        expect(await leads("/a")).toBe("/products/towel")
        expect(await leads("/a", await keyFor(outlet))).toBe(404)
        expect(await leads("/b")).toBe(404)
        expect(await leads("/products/towel?old=1")).toBe(404)
      })

      it("has the addresses that an entry had before, after the typed ones", async () => {
        const page = await createLivePage("about/team")
        await publish(page, { slug: "team" })

        expect((await ask("/about/team/?a=1")).data).toEqual({
          redirect: { url: "/team", is_typed: false },
        })
        const { id } = await add("/about/team", "/typed")
        expect(await leads("/about/team")).toBe("/typed")

        // A target that is gone gives way to the old address.
        const gone = await createPage("gone")
        await post(`${REDIRECTS}/${id}`, {
          reference: "page",
          reference_id: gone,
        })
        await api.delete(`${ENTRIES}/${gone}`, admin)
        expect(await leads("/about/team")).toBe("/team")
      })

      it("finds the old addresses of other types by the option `paths`", async () => {
        const { data } = await post(ENTRIES, {
          type: "post",
          title: "Care",
          slug: "care",
        })
        await publish(data.entry.id)
        await publish(data.entry.id, { slug: "linen-care" })

        expect(await leads("/blog/care")).toBe("/blog/linen-care")
        expect(await leads("/care")).toBe(404)
        // A page at that address is not shown there.
        await createLivePage("blog/care")
        expect(await leads("/blog/care")).toBe("/blog/linen-care")
      })

      it("leads away from no entry that is live", async () => {
        await add("/about", "/typed")
        const page = await createLivePage("about", {
          sales_channel_ids: [webshop],
        })

        expect(await leads("/about")).toBe(404)
        expect(await leads("/about", await keyFor(outlet))).toBe("/typed")
        await post(`${ENTRIES}/${page}/unpublish`)
        expect(await leads("/about")).toBe("/typed")
      })

      it("prefers a channel's own, for a request with that channel alone", async () => {
        await add("/a", "/all")
        await add("/a", { url: "/own", sales_channel_id: webshop })
        const both = await keyFor(webshop, outlet)

        expect(await leads("/a")).toBe("/own")
        expect(await leads("/a", await keyFor(outlet))).toBe("/all")
        expect(await leads("/a", both)).toBe("/all")
        expect(await leads("/a", both, { sales_channel_id: webshop })).toBe(
          "/own"
        )
        expect(
          (await ask("/a", key, { sales_channel_id: outlet })).status
        ).toBe(400)
      })

      it("leads to nothing when a delete has left a circle", async () => {
        const { id } = await add("/a", {
          url: "/out",
          sales_channel_id: webshop,
        })
        await add("/a", "/b")
        await add("/b", { url: "/a", sales_channel_id: webshop })
        expect(await leads("/b")).toBe("/a")

        await remove(`${REDIRECTS}/${id}`)

        expect([await leads("/a"), await leads("/b")]).toEqual([404, 404])
      })
    })
  },
})
