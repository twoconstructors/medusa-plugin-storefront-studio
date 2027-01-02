import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const URL = "/store/content/entries"

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Storefront = { headers: Record<string, string> }
    /** Its key has the webshop only. */
    let storefront: Storefront
    /** The ids of three sales channels. */
    let webshop: string
    let outlet: string
    let wholesale: string

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, config: object = storefront) =>
      await api.get(`${URL}${path}`, config).catch(({ response }) => response)

    const createDraft = async (content: object) => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({
        input: { type: "page", content, user_id: null },
      })
      return result.entry
    }
    const save = async (id: string, revision: number, content: object) =>
      await storefrontStudioSaveDraftWorkflow(getContainer()).run({
        input: { id, revision, content, user_id: null },
      })
    const publish = async (id: string, revision = 1) => {
      const { result } = await storefrontStudioPublishEntryWorkflow(
        getContainer()
      ).run({
        input: { id, revision, user_id: null },
      })
      return result.entry
    }
    /** A page that is live. */
    const createLive = async (title: string, slug: string, content = {}) =>
      await publish((await createDraft({ title, slug, ...content })).id)

    const addImage = async (id: string) =>
      await getContainer()
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .createImage({
          id,
          file_id: `${id}.png`,
          url: `https://files.example.com/${id}.png`,
          name: `${id}.png`,
          type: "image/png",
          size: 70,
          width: 1,
          height: 1,
          created_by: null,
        })
    /** The same image in an answer. */
    const imageOf = (id: string) => ({
      url: `https://files.example.com/${id}.png`,
      alt: "",
      width: 1,
      height: 1,
    })

    const hero = (heading: string, fields: object = {}) => ({
      type: "hero",
      fields: { heading, ...fields },
    })
    const paragraph = (text: string, href?: string) => ({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text,
              ...(href && { marks: [{ type: "link", attrs: { href } }] }),
            },
          ],
        },
      ],
    })
    const richText = (document: object) => ({
      type: "rich_text",
      fields: { content: JSON.stringify(document) },
    })

    /** The requests of a storefront whose key has these channels. */
    const createStorefront = async (channelIds: string[]) => {
      const container = getContainer()
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      if (channelIds.length > 0) {
        await linkSalesChannelsToApiKeyWorkflow(container).run({
          input: { id: keys[0].id, add: channelIds },
        })
      }
      return { headers: { "x-publishable-api-key": keys[0].token } }
    }

    beforeEach(async () => {
      const { result } = await createSalesChannelsWorkflow(getContainer()).run({
        input: {
          salesChannelsData: ["Webshop", "Outlet", "Wholesale"].map(
            (name) => ({ name })
          ),
        },
      })
      ;[webshop, outlet, wholesale] = ["Webshop", "Outlet", "Wholesale"].map(
        (name) => result.find((channel) => channel.name === name)!.id
      )
      storefront = await createStorefront([webshop])
    })

    it("refuses a request without a publishable key", async () => {
      await createLive("About us", "about-us")

      for (const path of ["/page", "/page/about-us"]) {
        const { status, data } = await get(path, {})
        expect(status).toBe(400)
        expect(data).toEqual({
          type: "not_allowed",
          message: expect.stringContaining("x-publishable-api-key"),
        })
        const wrong = { headers: { "x-publishable-api-key": "pk_wrong" } }
        expect((await get(path, wrong)).status).toBe(400)
        expect((await get(path)).status).toBe(200)
      }
    })

    describe("one entry", () => {
      it("has its fields and its blocks in order", async () => {
        const document = paragraph("Read this", "https://example.com/a")
        await addImage("image_1")
        await addImage("image_2")
        const entry = await createLive("About us", "about-us", {
          fields: {
            seo_title: "About",
            seo_image: "image_1",
            hide_from_search: true,
          },
          blocks: [
            hero("Hello", {
              text: "Welcome",
              image: "image_2",
              button_label: "Contact",
              button_link: "/contact",
            }),
            richText(document),
            hero("Bye"),
          ],
        })
        const [first, second, third] = entry.draft.blocks

        const { status, data } = await get("/page/about-us")

        expect(status).toBe(200)
        expect(data).toEqual({
          entry: {
            id: entry.id,
            type: "page",
            product_id: null,
            collection_id: null,
            category_id: null,
            locale: null,
            title: "About us",
            slug: "about-us",
            alternates: [{ locale: "en-US", slug: "about-us" }],
            published_at: entry.published_at,
            is_homepage: false,
            fields: {
              seo_title: "About",
              seo_description: "",
              seo_image: imageOf("image_1"),
              hide_from_search: true,
            },
            blocks: [
              {
                id: first.id,
                type: "hero",
                fields: {
                  heading: "Hello",
                  text: "Welcome",
                  image: imageOf("image_2"),
                  button_label: "Contact",
                  button_link: { url: "/contact" },
                },
              },
              { id: second.id, type: "rich_text", fields: { content: document } },
              {
                id: third.id,
                type: "hero",
                fields: {
                  heading: "Bye",
                  text: "",
                  image: null,
                  button_label: "",
                  button_link: null,
                },
              },
            ],
          },
        })
      })

      it("has an empty list for a page without blocks", async () => {
        await createLive("Empty", "empty")

        expect((await get("/page/empty")).data.entry.blocks).toEqual([])
      })

      it("does not show a change to the draft until it is published", async () => {
        const { id } = await createLive("Old", "old", { blocks: [hero("Old")] })
        const before = await get("/page/old")
        const listBefore = await get("/page")

        await save(id, 1, { title: "New", slug: "new", blocks: [hero("New")] })

        expect((await get("/page/old")).data).toEqual(before.data)
        expect((await get("/page")).data).toEqual(listBefore.data)
        expect((await get("/page/new")).status).toBe(404)

        await publish(id, 2)

        expect((await get("/page/new")).data.entry).toMatchObject({
          id,
          title: "New",
          blocks: [{ fields: { heading: "New" } }],
        })
        expect((await get("/page/old")).status).toBe(404)
      })

      it("gives the same 404 whatever the reason", async () => {
        await createDraft({ title: "Draft", slug: "draft" })
        const { id } = await createLive("Gone", "gone")
        await storefrontStudioUnpublishEntryWorkflow(getContainer()).run({
          input: { id },
        })
        await createLive("About us", "about-us")

        const answers = await Promise.all(
          [
            "/page/nope",
            "/page/draft",
            "/page/gone",
            "/page/About-us",
            "/page/%00",
            "/recipe/about-us",
            "/constructor/about-us",
            "/%00/about-us",
            "/recipe",
          ].map(async (path) => {
            const { status, data } = await get(path)
            return { status, data }
          })
        )

        for (const answer of answers) {
          expect(answer).toEqual({
            status: 404,
            data: { type: "not_found", message: answers[0].data.message },
          })
        }
      })

      it("returns a live value that does not pass its check as empty", async () => {
        const { id } = await createLive("About us", "about-us", {
          blocks: [
            hero("Hello", { button_label: "Go", button_link: "/go" }),
            richText(paragraph("Text")),
          ],
        })
        // As Medusa's translation screen could, past the plugin's checks.
        await dbConnection.raw(
          "update storefront_studio_hero set button_link = ? where entry_id = ?",
          ["javascript:alert(1)", id]
        )
        await dbConnection.raw(
          "update storefront_studio_rich_text set content = ? where entry_id = ?",
          ["<script>alert(1)</script>", id]
        )

        const { status, data } = await get("/page/about-us")

        expect(status).toBe(200)
        expect(data.entry.blocks).toMatchObject([
          { fields: { heading: "Hello", button_link: null } },
          { fields: { content: null } },
        ])
      })

      it("leaves out a block that is limited to some languages", async () => {
        await createLive("About us", "about-us", {
          blocks: [
            { ...hero("German"), locales: ["de-DE"] },
            { ...hero("Nowhere"), locales: [] },
            hero("Everywhere"),
          ],
        })

        expect((await get("/page/about-us")).data.entry.blocks).toMatchObject([
          { fields: { heading: "Everywhere" } },
        ])
      })

      it("is never half old and half new", async () => {
        const { id } = await createLive("Old", "about", {
          blocks: [hero("Old")],
        })
        // Lets the request read the entry, and then makes it wait for the block.
        const publisher = await dbConnection.transaction()
        await publisher.raw(
          "lock table storefront_studio_hero in access exclusive mode"
        )
        const request = get("/page/about")
        let waiting = 0
        for (let tries = 0; waiting < 1 && tries < 100; tries++) {
          await new Promise((resolve) => setTimeout(resolve, 50))
          const { rows } = await dbConnection.raw(
            `select count(*)::int as count from pg_stat_activity
             where datname = current_database() and wait_event_type = 'Lock'`
          )
          waiting = rows[0].count
        }
        await publisher.raw(
          "update storefront_studio_entry set title = 'New' where id = ?",
          [id]
        )
        await publisher.raw(
          "update storefront_studio_hero set heading = 'New' where entry_id = ?",
          [id]
        )
        await publisher.commit()

        const { data } = await request

        expect(waiting).toBe(1)
        expect(data.entry).toMatchObject({
          title: "Old",
          blocks: [{ fields: { heading: "Old" } }],
        })
        expect((await get("/page/about")).data.entry).toMatchObject({
          title: "New",
          blocks: [{ fields: { heading: "New" } }],
        })
      })
    })

    describe("the list", () => {
      it("has the live entries without blocks, the last published first", async () => {
        await addImage("image_1")
        const first = await createLive("First", "first", {
          fields: { seo_title: "One", seo_image: "image_1" },
          blocks: [hero("A")],
        })
        const second = await createLive("Second", "second", {
          fields: { hide_from_search: true },
        })
        await createDraft({ title: "Draft", slug: "draft" })

        const { status, data } = await get("/page")

        expect(status).toBe(200)
        expect(data).toEqual({
          entries: [
            {
              id: second.id,
              type: "page",
              product_id: null,
              collection_id: null,
              category_id: null,
              locale: null,
              title: "Second",
              slug: "second",
              alternates: [{ locale: "en-US", slug: "second" }],
              published_at: second.published_at,
              is_homepage: false,
              fields: {
                seo_title: "",
                seo_description: "",
                seo_image: null,
                hide_from_search: true,
              },
            },
            {
              id: first.id,
              type: "page",
              product_id: null,
              collection_id: null,
              category_id: null,
              locale: null,
              title: "First",
              slug: "first",
              alternates: [{ locale: "en-US", slug: "first" }],
              published_at: first.published_at,
              is_homepage: false,
              fields: {
                seo_title: "One",
                seo_description: "",
                seo_image: imageOf("image_1"),
                hide_from_search: false,
              },
            },
          ],
          count: 2,
          offset: 0,
          limit: 20,
        })
      })

      it("is empty when nothing is live", async () => {
        await createDraft({ title: "Draft", slug: "draft" })

        const { status, data } = await get("/page")

        expect(status).toBe(200)
        expect(data).toEqual({ entries: [], count: 0, offset: 0, limit: 20 })
      })

      it("comes in pages", async () => {
        for (const slug of ["a", "b", "c"]) {
          await createLive(slug.toUpperCase(), slug)
        }
        const slugs = async (query: string) => {
          const { status, data } = await get(`/page?${query}`)
          expect(status).toBe(200)
          expect(data.count).toBe(3)
          return data.entries.map(({ slug }: { slug: string }) => slug)
        }

        expect(await slugs("limit=2")).toEqual(["c", "b"])
        expect(await slugs("limit=2&offset=2")).toEqual(["a"])
        expect(await slugs("offset=3")).toEqual([])
        expect((await get("/page?limit=2&offset=1")).data).toMatchObject({
          offset: 1,
          limit: 2,
        })
        for (const query of ["limit=0", "limit=101", "offset=-1", "limit=x"]) {
          expect((await get(`/page?${query}`)).status).toBe(400)
        }
      })

      it("is in the original for a language that the store does not have", async () => {
        await createLive("About us", "about-us")

        for (const path of ["/page", "/page/about-us"]) {
          const { status, data } = await get(`${path}?locale=de-DE`)
          expect(status).toBe(200)
          expect(data).toEqual((await get(path)).data)
        }
      })
    })

    describe("sales channels", () => {
      /** The titles in a list, whose `count` has to agree. */
      const titles = async (from: Storefront, query = "") => {
        const { status, data } = await get(`/page${query}`, from)
        expect(status).toBe(200)
        expect(data.count).toBe(data.entries.length)
        return data.entries.map(({ title }: { title: string }) => title)
      }
      /** The title of the page at an address, or the error's status. */
      const visit = async (from: Storefront, path: string) => {
        const { status, data } = await get(`/page/${path}`, from)
        return status === 200 ? data.entry.title : status
      }

      it("hide a page of another channel as if it did not exist", async () => {
        await createLive("Outlet", "outlet", { sales_channel_ids: [outlet] })
        await createLive("Webshop", "webshop", { sales_channel_ids: [webshop] })
        await createLive("Both", "both", {
          sales_channel_ids: [webshop, outlet],
        })
        await createLive("Everywhere", "everywhere")

        const hidden = await get("/page/outlet")
        const unknown = await get("/page/nope")
        expect(hidden.status).toBe(404)
        expect(hidden.data).toEqual(unknown.data)
        expect(await titles(storefront)).toEqual([
          "Everywhere",
          "Both",
          "Webshop",
        ])
        for (const slug of ["webshop", "both", "everywhere"]) {
          expect((await get(`/page/${slug}`)).status).toBe(200)
        }

        const other = await createStorefront([outlet])
        expect(await titles(other)).toEqual(["Everywhere", "Both", "Outlet"])
        expect(await visit(other, "outlet")).toBe("Outlet")
        expect(await visit(other, "webshop")).toBe(404)
      })

      it("change for visitors when a page is published, not when it is saved", async () => {
        const { id } = await createLive("About", "about", {
          sales_channel_ids: [webshop],
        })
        const other = await createStorefront([outlet])

        await save(id, 1, {
          title: "About",
          slug: "about",
          sales_channel_ids: [outlet],
        })
        expect(await visit(storefront, "about")).toBe("About")
        expect(await visit(other, "about")).toBe(404)

        await publish(id, 2)
        expect(await visit(storefront, "about")).toBe(404)
        expect(await titles(storefront)).toEqual([])
        expect(await visit(other, "about")).toBe("About")
      })

      it("give each storefront its own page at one address", async () => {
        await createLive("Webshop", "about", { sales_channel_ids: [webshop] })
        await createLive("Outlet", "about", { sales_channel_ids: [outlet] })

        expect(await visit(storefront, "about")).toBe("Webshop")
        expect(await visit(await createStorefront([outlet]), "about")).toBe(
          "Outlet"
        )
      })

      it("have to be the key's own", async () => {
        await createLive("Outlet", "about", { sales_channel_ids: [outlet] })
        await createLive("Everywhere", "everywhere")

        for (const path of ["/page", "/page/about", "/page/everywhere"]) {
          for (const channel of [outlet, "sc_unknown", ""]) {
            const { status, data } = await get(
              `${path}?sales_channel_id=${channel}`
            )
            expect(status).toBe(400)
            expect(data).toEqual({
              type: "invalid_data",
              message: expect.stringContaining("sales_channel_id"),
            })
          }
          // One channel, not a list of them.
          const several = `sales_channel_id=${webshop}&sales_channel_id=${outlet}`
          expect((await get(`${path}?${several}`)).status).toBe(400)
        }
        expect(await titles(storefront, `?sales_channel_id=${webshop}`)).toEqual(
          ["Everywhere"]
        )
      })

      it("are needed on the key", async () => {
        await createLive("Everywhere", "everywhere")
        const without = await createStorefront([])

        for (const path of [
          "/page",
          "/page/everywhere",
          `/page/everywhere?sales_channel_id=${webshop}`,
        ]) {
          const { status, data } = await get(path, without)
          expect(status).toBe(400)
          expect(data).toEqual({
            type: "invalid_data",
            message: "The publishable key has no sales channel.",
          })
        }
      })

      it("of one key are listed together, each page once", async () => {
        const several = await createStorefront([webshop, outlet])
        await createLive("Both", "both", {
          sales_channel_ids: [webshop, outlet],
        })
        await createLive("Everywhere", "everywhere")
        await createLive("Webshop", "about", { sales_channel_ids: [webshop] })
        await createLive("Outlet", "about", { sales_channel_ids: [outlet] })
        await createLive("Wholesale", "wholesale", {
          sales_channel_ids: [wholesale],
        })

        expect(await titles(several)).toEqual([
          "Outlet",
          "Webshop",
          "Everywhere",
          "Both",
        ])
        expect(await titles(several, `?sales_channel_id=${outlet}`)).toEqual([
          "Outlet",
          "Everywhere",
          "Both",
        ])
        // The pages of the list are cut after the filter.
        const { data } = await get("/page?limit=2&offset=2", several)
        expect(data).toMatchObject({
          entries: [{ title: "Everywhere" }, { title: "Both" }],
          count: 4,
        })
      })

      it("of one key have to be told apart where an address has two pages", async () => {
        const several = await createStorefront([webshop, outlet])
        await createLive("Webshop", "about", { sales_channel_ids: [webshop] })
        await createLive("Outlet", "about", { sales_channel_ids: [outlet] })
        await createLive("Both", "both", {
          sales_channel_ids: [webshop, outlet],
        })

        const { status, data } = await get("/page/about", several)
        expect(status).toBe(400)
        expect(data).toEqual({
          type: "invalid_data",
          code: "sales_channel_required",
          message: expect.stringContaining("sales_channel_id"),
        })

        const inChannel = (id: string) => `about?sales_channel_id=${id}`
        expect(await visit(several, inChannel(webshop))).toBe("Webshop")
        expect(await visit(several, inChannel(outlet))).toBe("Outlet")
        // One page in both channels is not two.
        expect(await visit(several, "both")).toBe("Both")
        // The other page is in no channel of this key.
        const other = await createStorefront([webshop, wholesale])
        expect(await visit(other, "about")).toBe("Webshop")
      })

      it("are in no answer", async () => {
        const several = await createStorefront([webshop, outlet])
        await createLive("Webshop", "about", { sales_channel_ids: [webshop] })
        await createLive("Outlet", "about", { sales_channel_ids: [outlet] })
        await createLive("Both", "both", {
          sales_channel_ids: [webshop, outlet],
        })

        for (const path of ["/page", "/page/both", "/page/about"]) {
          const answer = JSON.stringify((await get(path, several)).data)
          expect(answer).not.toContain(webshop)
          expect(answer).not.toContain(outlet)
        }
      })

      it("are not found under a misspelt name", async () => {
        await createLive("About", "about")

        for (const path of ["/page", "/page/about"]) {
          const { status } = await get(`${path}?sales_channel=${webshop}`)
          expect(status).toBe(400)
        }
      })
    })
  },
})
