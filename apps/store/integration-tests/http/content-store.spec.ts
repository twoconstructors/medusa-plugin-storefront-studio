import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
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
    let storefront: { headers: Record<string, string> }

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

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } })
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Webshop", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channels[0].id] },
      })
      storefront = { headers: { "x-publishable-api-key": keys[0].token } }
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
        // The images are left out: their ids say nothing to a storefront.
        expect(data).toEqual({
          entry: {
            id: entry.id,
            type: "page",
            title: "About us",
            slug: "about-us",
            published_at: entry.published_at,
            fields: {
              seo_title: "About",
              seo_description: "",
              hide_from_search: true,
            },
            blocks: [
              {
                id: first.id,
                type: "hero",
                fields: {
                  heading: "Hello",
                  text: "Welcome",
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
              title: "Second",
              slug: "second",
              published_at: second.published_at,
              fields: {
                seo_title: "",
                seo_description: "",
                hide_from_search: true,
              },
            },
            {
              id: first.id,
              type: "page",
              title: "First",
              slug: "first",
              published_at: first.published_at,
              fields: {
                seo_title: "One",
                seo_description: "",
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

      it("answers a request that names a language, in the original", async () => {
        await createLive("About us", "about-us")

        for (const path of ["/page", "/page/about-us"]) {
          const { status, data } = await get(`${path}?locale=de-DE`)
          expect(status).toBe(200)
          expect(data).toEqual((await get(path)).data)
        }
      })
    })
  },
})
