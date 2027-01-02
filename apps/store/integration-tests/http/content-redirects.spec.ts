import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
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
import { GET as checkAddress } from "medusa-plugin-storefront-studio/api/admin/content/redirects/address/route"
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

    describe("the import of a file", () => {
      const IMPORTS = `${REDIRECTS}/imports`
      const upload = async (content: string | Buffer, name = "old.csv") => {
        const body = new FormData()
        body.append("file", new Blob([content as BlobPart]), name)
        return await api
          .post(IMPORTS, body, admin)
          .catch(({ response }: Row) => response)
      }
      const confirm = async (id: string) =>
        await post(`${IMPORTS}/${id}/confirm`)
      const notifications = async () =>
        (
          await getContainer()
            .resolve(Modules.NOTIFICATION)
            .listNotifications({ channel: "feed" })
        ).map(({ data }) => data)

      it("says what it would do, and does it once it is confirmed", async () => {
        const kept = await add("/kept", "/a")
        const changed = await add("/changed", "/a")
        events = []
        const { status, data } = await upload(
          [
            "Old address;Leads to;Sales channel",
            "https://old.example/shop/towel.html?id=12#top;/products/towel;",
            "/kept;/a;",
            "/changed/;/b;",
            "/trade;/wholesale;Outlet",
            `/trade;/shop;${webshop}`,
            "/self;/self;",
            "/nowhere;;",
            "/there;/here;",
            "/here;/there;",
            "/channel;/a;Nobody",
            "/;/a;",
            "/there;/c;",
          ].join("\r\n")
        )
        const summary = {
          created: 4,
          updated: 1,
          unchanged: 1,
          left_out: [
            [7, "/self", "leads_to_itself", null],
            [8, "/nowhere", "required", null],
            [10, "/here", "circle", 9],
            [11, "/channel", "unknown_channel", null],
            [12, "/", "homepage_address", null],
            [13, "/there", "repeated", 9],
          ].map(([line, path, code, with_line]) => ({
            line,
            path,
            code,
            with_line,
          })),
        }
        expect({ status, data }).toEqual({
          status: 202,
          data: { transaction_id: expect.any(String), summary },
        })
        expect(await all()).toEqual(["/changed /a", "/kept /a"])

        expect(await confirm(data.transaction_id)).toMatchObject({
          status: 202,
          data: { summary },
        })
        expect(await all()).toEqual([
          "/changed /b",
          "/kept /a",
          "/shop/towel.html?id=12 /products/towel",
          "/there /here",
          expect.stringMatching(/^\/trade /),
          expect.stringMatching(/^\/trade /),
        ])
        expect((await get(`${REDIRECTS}/${changed.id}`)).data.redirect.url).toBe(
          "/b"
        )
        expect((await get(`${REDIRECTS}/${kept.id}`)).data).toEqual({
          redirect: kept,
        })
        const kinds = events.map((event) => event.split(" ")[0]).sort()
        expect(kinds).toEqual([...Array(4).fill("created"), "updated"])
        expect(await notifications()).toEqual([
          {
            title: "Redirect import",
            description: "old.csv: 4 added, 1 changed, 6 left out.",
          },
        ])

        // A file that is sent again changes nothing more.
        const again = await upload("/kept,/a\n/changed,/b")
        expect(again.data.summary).toEqual({
          created: 0,
          updated: 0,
          unchanged: 2,
          left_out: [],
        })
        // Each has to end, because the runner waits for it.
        expect((await confirm(again.data.transaction_id)).status).toBe(202)
        expect((await confirm(data.transaction_id)).status).toBe(404)
        expect(await all()).toHaveLength(6)
      })

      it("looks again at what there is when it is confirmed", async () => {
        const { data } = await upload("/a,/b\n/c,/d")
        await add("/b", "/a")
        await add("/c", "/other")
        await confirm(data.transaction_id)

        expect(await all()).toEqual(["/b /a", "/c /d"])
        expect(await notifications()).toEqual([
          expect.objectContaining({
            description: "old.csv: 0 added, 1 changed, 1 left out.",
          }),
        ])
      })

      it("leaves out the redirects of a channel that is deleted meanwhile", async () => {
        const { data } = await upload("/a,/b,Outlet\n/a,/b,Webshop")
        expect(data.summary.created).toBe(2)
        await deleteSalesChannelsWorkflow(getContainer()).run({
          input: { ids: [outlet] },
        })
        const done = await confirm(data.transaction_id)
        expect(done.data.summary).toMatchObject({
          created: 1,
          left_out: [{ line: 1, path: "/a", code: "unknown_channel" }],
        })
        expect(await all()).toHaveLength(1)
      })

      it("undoes everything and says so when a later step fails", async () => {
        await add("/a", "/b")
        // The last one makes a circle with the one that is put back, unless it is gone.
        const { data } = await upload("/a,/c\n/d,/e\n/b,/a")
        const bus = getContainer().resolve(Modules.EVENT_BUS)
        const send = bus.emit.bind(bus)
        // The workflow's own event, in the step after the import.
        const emit = jest
          .spyOn(bus, "emit")
          .mockImplementation(async (...args: Parameters<typeof send>) => {
            if (JSON.stringify(args[0]).includes(RedirectEvents.CREATED)) {
              throw new Error("No events today")
            }
            await send(...args)
          })
        try {
          expect(
            (await confirm(data.transaction_id)).status
          ).toBeGreaterThanOrEqual(400)
        } finally {
          emit.mockRestore()
        }

        expect(await all()).toEqual(["/a /b"])
        expect(await notifications()).toEqual([
          {
            title: "Redirect import",
            description:
              "The file old.csv could not be imported. Nothing was changed.",
          },
        ])
      })

      it("refuses a file that it cannot read", async () => {
        const code = async (content: string | Buffer) => {
          const { status, data } = await upload(content)
          return `${status} ${data.code}`
        }
        expect(await code(Buffer.from("/\xe4,/b", "latin1"))).toBe(
          "400 redirect_file_not_utf8"
        )
        expect(await code("")).toBe("400 redirect_file_empty")
        expect(await code("Old,New")).toBe("400 redirect_file_empty")
        expect(await code('/a,/b\n"/c,/d\n/e,/f')).toBe(
          "400 redirect_file_open_quote"
        )
        // Not taken for the names of the columns.
        const { data } = await upload("shop/a.html,shop/b.html\n/a,/b")
        expect(data.summary.left_out).toHaveLength(1)
        // The runner waits for it.
        await confirm(data.transaction_id)
        expect(await code("/a,/b\n".repeat(10_001))).toBe(
          "400 redirect_file_too_long"
        )
        expect(await code(Buffer.alloc(5 * 1024 * 1024 + 1, "a"))).toBe(
          "400 redirect_file_too_large"
        )
        expect((await post(IMPORTS, {})).status).toBe(400)
        expect((await confirm("nothing")).status).toBe(404)
      })

      it("takes as many as a file can have", async () => {
        const lines = Array.from(
          { length: 10_000 },
          (_, index) => `/old/${index}.html,/new/${index}`
        )
        const { data } = await upload(lines.join("\n"))
        expect(data.summary.created).toBe(10_000)
        expect((await confirm(data.transaction_id)).status).toBe(202)
        await add("/mine", "/x")

        // And as many can be found and deleted at once, after a wrong file.
        expect((await get(`${REDIRECTS}?limit=101`)).status).toBe(400)
        const found = await get(
          `${REDIRECTS}?q=/old&order=path&fields=id&limit=10000`
        )
        expect(found.data.count).toBe(10_000)
        expect(found.data.redirects[0]).toEqual({ id: expect.any(String) })
        const ids = found.data.redirects.map(({ id }: Row) => id)
        const batch = `${REDIRECTS}/batch`
        expect((await post(batch, { delete: [...ids, "one more"] })).status).toBe(
          400
        )
        expect((await post(batch, { delete: ids })).status).toBe(200)
        expect(await all()).toEqual(["/mine /x"])
      })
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
          hidden_by: null,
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

      it("delete several, all or none", async () => {
        const [a, b, c] = [
          await add("/a", "/x"),
          await add("/b", "/x"),
          await add("/c", "/x"),
        ]
        const batch = `${REDIRECTS}/batch`
        for (const body of [{}, { delete: [] }, { delete: ["\0"] }, { url: "/a" }]) {
          expect((await post(batch, body)).status).toBe(400)
        }
        expect(
          (await post(batch, { delete: [a.id, "sfredirect_1", b.id] })).status
        ).toBe(404)
        expect(await all()).toHaveLength(3)

        events = []
        expect((await post(batch, { delete: [b.id, a.id, b.id] })).data).toEqual({
          deleted: { ids: [b.id, a.id], object: "redirect", deleted: true },
        })
        expect(await all()).toEqual(["/c /x"])
        expect(events.sort()).toEqual(
          [a, b].map(({ id }) => `deleted ${id}`).sort()
        )
        admin = { headers: {} }
        expect((await post(batch, { delete: [c.id] })).status).toBe(401)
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
        const reference_id = await createProduct("towel", ProductStatus.DRAFT)
        await add("/p", { reference: "product", reference_id })
        expect(await paths("reference=product")).toEqual(["/p"])
        expect(await paths("reference=address&q=two")).toEqual(["/a?x=1"])
        expect(await paths("reference=product&reference=address")).toHaveLength(4)
        expect((await get(`${REDIRECTS}?limit=1`)).data).toMatchObject({
          count: 4,
          offset: 0,
          limit: 1,
        })
        expect((await get(`${REDIRECTS}?order=url`)).status).toBe(400)
      })

      it("tell what visitors see at the old address", async () => {
        const hiddenBy = async (path: string, channel?: string) => {
          const query = new URLSearchParams({
            path,
            ...(channel && { sales_channel_id: channel }),
          })
          const { status, data } = await get(`${REDIRECTS}/address?${query}`)
          expect(status).toBe(200)
          return data.hidden_by
        }
        const faq = await createPage("faq", { sales_channel_ids: [webshop] })
        await add("/faq?x=1", "/a")
        expect(await hiddenBy("/faq")).toBeNull()
        await publish(faq, {
          slug: "faq",
          sales_channel_ids: [webshop],
          translations: {
            "de-DE": { is_enabled: true, slug: "fragen", fields: {} },
          },
        })
        const page = {
          type: "page",
          id: faq,
          title: "Page",
          sales_channel_ids: [webshop],
        }
        expect(await hiddenBy("/faq/")).toEqual(page)
        expect(await hiddenBy("/fragen")).toEqual(page)
        expect(await hiddenBy("/faq", webshop)).toEqual({
          ...page,
          sales_channel_ids: null,
        })
        expect(await hiddenBy("/faq", outlet)).toBeNull()
        expect(await hiddenBy("no address")).toBeNull()

        const towel = await createProduct("towel", ProductStatus.PUBLISHED)
        await createProduct("draft", ProductStatus.DRAFT)
        expect(await hiddenBy("/products/towel")).toEqual({
          type: "product",
          id: towel,
          title: "towel",
          sales_channel_ids: expect.any(Array),
        })
        expect(await hiddenBy("/products/draft")).toBeNull()

        expect(
          (await get(`${REDIRECTS}/address?path=%2F%C3%BCber%2F%3Fb%3D1%26a%3D2`))
            .data.path
        ).toBe((await add("/über?a=2&b=1", "/a")).path)
        await remove(
          `${REDIRECTS}/${(await get(`${REDIRECTS}?q=ber`)).data.redirects[0].id}`
        )

        await add("/free", "/a")
        const { data } = await get(`${REDIRECTS}?order=path`)
        expect(data.redirects.map(({ hidden_by }: Row) => hidden_by)).toEqual([
          page,
          null,
        ])
      })

      it("tell nothing of a product to a role that may not read it", async () => {
        const towel = await createProduct("towel", ProductStatus.PUBLISHED)
        await add("/products/towel", "/a")
        const isInstalled = MedusaModule.isInstalled.bind(MedusaModule)
        const installed = jest
          .spyOn(MedusaModule, "isInstalled")
          .mockImplementation(
            (...args) => args[0] === Modules.RBAC || isInstalled(...args)
          )
        const answerFor = async (
          permissions: string[],
          sales_channel_id?: string
        ) => {
          let answer: Row = {}
          await checkAddress(
            {
              scope: getContainer(),
              validatedQuery: { path: "/products/towel", sales_channel_id },
              rbac_context: { permissions },
            } as any,
            { json: (body: Row) => (answer = body) } as any
          )
          return answer.hidden_by
        }
        try {
          expect(await answerFor([])).toBeNull()
          expect(await answerFor(["product:read"])).toMatchObject({ id: towel })
          // It may be in another channel, which this role is not told.
          expect(await answerFor(["product:read"], outlet)).toBeNull()
        } finally {
          installed.mockRestore()
        }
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
        for (const [path, code] of [
          ["/", "homepage_address"],
          ["/?p=1", "homepage_address"],
          ["//a", "invalid_address"],
          ["/a#b", "invalid_address"],
          [`/${"ä".repeat(1000)}`, "address_too_long"],
        ]) {
          expect(await refused({ path, url: "/x" })).toEqual([`path ${code}`])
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
