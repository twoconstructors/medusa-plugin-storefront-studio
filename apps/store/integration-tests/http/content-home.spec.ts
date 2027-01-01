import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioRemovePlacementWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioSetPlacementWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const HOME = "/store/content/home"
const PAGES = "/store/content/entries/page"

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Storefront = { headers: Record<string, string> }
    /** The ids of three sales channels. */
    let webshop: string
    let outlet: string
    let wholesale: string
    /** Its key has the webshop only. */
    let storefront: Storefront
    /** Its key has the webshop and the outlet. */
    let several: Storefront

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, config: object = storefront) =>
      await api.get(path, config).catch(({ response }) => response)
    const inChannel = (id: string) => `?sales_channel_id=${id}`

    /** The id of a page that is live, at an address like its title. */
    const createLive = async (title: string, content: object = {}) => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({
        input: {
          type: "page",
          content: { title, slug: title.toLowerCase(), ...content },
          user_id: null,
        },
      })
      const { id } = result.entry
      await publish(id, 1)
      return id
    }
    const publish = async (id: string, revision: number) =>
      await storefrontStudioPublishEntryWorkflow(getContainer()).run({
        input: { id, revision, user_id: null },
      })
    /** Makes a page the homepage of a channel, or the default one. */
    const place = async (entry_id: string, sales_channel_id: string | null) => {
      const { result } = await storefrontStudioSetPlacementWorkflow(
        getContainer()
      ).run({
        input: { role: "homepage", sales_channel_id, entry_id },
      })
      return result.placement
    }

    /** The title of the homepage, or the error's status. */
    const home = async (from: Storefront, query = "") => {
      const { status, data } = await get(`${HOME}${query}`, from)
      if (status !== 200) {
        return status
      }
      // It is the same answer as at the page's own address.
      const { slug } = data.entry
      expect((await get(`${PAGES}/${slug}${query}`, from)).data).toEqual(data)
      return data.entry.title
    }
    /** The titles of the pages in the list that say they are the homepage. */
    const marked = async (from: Storefront, query = "") => {
      const { status, data } = await get(`${PAGES}${query}`, from)
      expect(status).toBe(200)
      return data.entries
        .filter(({ is_homepage }: { is_homepage: unknown }) => {
          expect(typeof is_homepage).toBe("boolean")
          return is_homepage
        })
        .map(({ title }: { title: string }) => title)
    }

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

    /**
     * Starts a request while a table is locked, makes the changes once it waits
     * for the table, and returns its answer.
     */
    const changeDuring = async (
      table: string,
      request: () => Promise<{ data: any }>,
      changes: [sql: string, values: string[]][]
    ) => {
      const editor = await dbConnection.transaction()
      await editor.raw("lock table ?? in access exclusive mode", [table])
      const started = request()
      let waiting = 0
      for (let tries = 0; waiting < 1 && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        waiting = rows[0].count
      }
      for (const [sql, values] of changes) {
        await editor.raw(sql, values)
      }
      await editor.commit()
      const { data } = await started
      expect(waiting).toBe(1)
      return data.entry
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
      several = await createStorefront([webshop, outlet])
    })

    it("is a whole entry, with its blocks and its own address", async () => {
      const id = await createLive("Start", {
        blocks: [{ type: "hero", fields: { heading: "Hello" } }],
      })
      await place(id, null)

      const { status, data } = await get(HOME)

      expect(status).toBe(200)
      expect(data).toEqual({
        entry: {
          id,
          type: "page",
          product_id: null,
          collection_id: null,
          category_id: null,
          locale: null,
          title: "Start",
          slug: "start",
          alternates: [{ locale: "en-US", slug: "start" }],
          published_at: expect.any(String),
          is_homepage: true,
          fields: {
            seo_title: "",
            seo_description: "",
            seo_image: null,
            hide_from_search: false,
          },
          blocks: [
            {
              id: expect.any(String),
              type: "hero",
              fields: {
                heading: "Hello",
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

    it("is the channel's own, or else the default", async () => {
      await place(await createLive("Default"), null)
      const own = await place(
        await createLive("Own", { sales_channel_ids: [webshop] }),
        webshop
      )
      const other = await createStorefront([outlet])

      expect(await home(storefront)).toBe("Own")
      expect(await home(storefront, inChannel(webshop))).toBe("Own")
      expect(await home(other)).toBe("Default")

      await storefrontStudioRemovePlacementWorkflow(getContainer()).run({
        input: { id: own.id },
      })
      expect(await home(storefront)).toBe("Default")
    })

    it("answers the usual 404 where there is none", async () => {
      await createLive("Page")
      const unknown = await get(`${PAGES}/nope`)
      const missing = await get(HOME)
      expect(missing.status).toBe(404)
      expect(missing.data).toEqual(unknown.data)

      // One of another channel is none here.
      await place(await createLive("Outlet"), outlet)
      expect((await get(HOME)).data).toEqual(unknown.data)
      expect(await marked(storefront)).toEqual([])
      expect(await home(await createStorefront([outlet]))).toBe("Outlet")
    })

    it("does not fall back to the default when the channel's own is offline", async () => {
      await place(await createLive("Default"), null)
      const id = await createLive("Own")
      await place(id, webshop)
      // As undoing a failed publish does when another page took the address.
      await dbConnection.raw(
        `update storefront_studio_entry
         set slug = null, published_at = null, title = '' where id = ?`,
        [id]
      )

      expect(await home(storefront)).toBe(404)
      expect(await marked(storefront)).toEqual([])
      expect(await home(await createStorefront([outlet]))).toBe("Default")
    })

    it("is never a page of another channel, also when a placement is wrong", async () => {
      const outside = await createLive("Outside", {
        sales_channel_ids: [wholesale],
      })
      const start = await createLive("Start")
      const { id: defaultId } = await place(start, null)
      const { id: ownId } = await place(start, webshop)
      const unknown = await get(`${PAGES}/nope`)
      // Past the plugin's checks, which refuse such a homepage.
      const lead = async (placementId: string) =>
        await dbConnection.raw(
          "update storefront_studio_placement set entry_id = ? where id = ?",
          [outside, placementId]
        )

      await lead(ownId)
      const own = await get(HOME)
      expect({ status: own.status, data: own.data }).toEqual({
        status: 404,
        data: unknown.data,
      })
      expect((await get(`${PAGES}/outside`)).status).toBe(404)
      expect(await home(several)).toBe("Start")

      await lead(defaultId)
      expect(await home(several)).toBe(404)
      expect(await home(await createStorefront([wholesale]))).toBe("Outside")
    })

    it("is the default for a key with several channels that names none", async () => {
      await place(await createLive("Webshop"), webshop)
      await place(await createLive("Outlet"), outlet)
      expect(await home(several)).toBe(404)
      expect(await marked(several)).toEqual([])

      await place(await createLive("Default"), null)

      expect(await home(several)).toBe("Default")
      expect(await home(several, inChannel(webshop))).toBe("Webshop")
      expect(await home(several, inChannel(outlet))).toBe("Outlet")
    })

    it("is marked for the channel that asks", async () => {
      // One page in all channels: the homepage of the webshop only.
      await place(await createLive("Start"), webshop)
      await place(await createLive("Default"), null)
      const isHomepage = async (slug: string, query = "") =>
        (await get(`${PAGES}/${slug}${query}`, several)).data.entry.is_homepage

      expect(await isHomepage("start", inChannel(webshop))).toBe(true)
      expect(await isHomepage("start", inChannel(outlet))).toBe(false)
      expect(await isHomepage("start")).toBe(false)
      expect(await isHomepage("default", inChannel(webshop))).toBe(false)
      expect(await isHomepage("default", inChannel(outlet))).toBe(true)
      expect(await isHomepage("default")).toBe(true)

      expect(await marked(several, inChannel(webshop))).toEqual(["Start"])
      expect(await marked(several, inChannel(outlet))).toEqual(["Default"])
      expect(await marked(several)).toEqual(["Default"])
    })

    it("changes at once, but its content only on a publish", async () => {
      const first = await createLive("First")
      await place(first, null)
      expect(await home(storefront)).toBe("First")

      await storefrontStudioSaveDraftWorkflow(getContainer()).run({
        input: {
          id: first,
          revision: 1,
          content: { title: "Changed", slug: "first" },
          user_id: null,
        },
      })
      expect(await home(storefront)).toBe("First")
      await publish(first, 2)
      expect(await home(storefront)).toBe("Changed")

      await place(await createLive("Second"), null)
      expect(await home(storefront)).toBe("Second")
      expect(await marked(storefront)).toEqual(["Second"])
    })

    it("takes the key and the channel as the other routes do", async () => {
      await place(await createLive("Start"), null)

      expect((await get(HOME, {})).status).toBe(400)
      expect((await get(HOME, await createStorefront([]))).data).toEqual({
        type: "invalid_data",
        message: "The publishable key has no sales channel.",
      })
      for (const query of [
        inChannel(wholesale),
        inChannel("sc_unknown"),
        inChannel(""),
        `${inChannel(webshop)}&sales_channel_id=${outlet}`,
        `?sales_channel=${webshop}`,
      ]) {
        const { status } = await get(`${HOME}${query}`, several)
        expect({ query, status }).toEqual({ query, status: 400 })
      }
      // A language that the store does not have.
      const translated = await get(`${HOME}?locale=de-DE`)
      expect(translated.data).toEqual((await get(HOME)).data)
    })

    it("tells no channel's id", async () => {
      const content = { sales_channel_ids: [webshop, outlet] }
      await place(await createLive("Start", content), webshop)

      const { status, data } = await get(
        `${HOME}${inChannel(webshop)}`,
        several
      )

      expect(status).toBe(200)
      for (const channel of [webshop, outlet]) {
        expect(JSON.stringify(data)).not.toContain(channel)
      }
    })

    describe("changed during a request,", () => {
      const hero = (heading: string) => ({ type: "hero", fields: { heading } })

      it("is never half old and half new", async () => {
        const id = await createLive("Old", { blocks: [hero("Old")] })
        await place(id, null)

        // It has found the homepage and waits for the block.
        const entry = await changeDuring(
          "storefront_studio_hero",
          async () => await get(HOME),
          [
            [
              "update storefront_studio_entry set title = 'New' where id = ?",
              [id],
            ],
            [
              "update storefront_studio_hero set heading = 'New' where entry_id = ?",
              [id],
            ],
          ]
        )

        expect(entry).toMatchObject({
          title: "Old",
          is_homepage: true,
          blocks: [{ fields: { heading: "Old" } }],
        })
        expect((await get(HOME)).data.entry).toMatchObject({
          title: "New",
          blocks: [{ fields: { heading: "New" } }],
        })
      })

      it("is marked as it was when the page was read", async () => {
        const id = await createLive("Old")
        const { id: placementId } = await place(id, null)
        const next = await createLive("Next")

        // It has found the page and waits for the homepage.
        const entry = await changeDuring(
          "storefront_studio_placement",
          async () => await get(`${PAGES}/old`),
          [
            [
              "update storefront_studio_entry set title = 'New' where id = ?",
              [id],
            ],
            [
              "update storefront_studio_placement set entry_id = ? where id = ?",
              [next, placementId],
            ],
          ]
        )

        expect(entry).toMatchObject({ title: "Old", is_homepage: true })
        expect((await get(`${PAGES}/old`)).data.entry).toMatchObject({
          title: "New",
          is_homepage: false,
        })
      })
    })
  },
})
