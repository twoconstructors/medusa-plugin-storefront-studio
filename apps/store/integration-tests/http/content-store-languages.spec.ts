import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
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
  storefrontStudioSetPlacementWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const HOME = "/store/content/home"
const PAGES = "/store/content/entries/page"

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Storefront = { headers: Record<string, string> }
    /** The ids of two sales channels. */
    let webshop: string
    let outlet: string
    /** Its key has both. */
    let storefront: Storefront

    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, headers: Record<string, string> = {}) =>
      await api
        .get(path, { headers: { ...storefront.headers, ...headers } })
        .catch(({ response }) => response)
    /** The entry at a page's address or on the homepage. */
    const visit = async (path: string): Promise<Row> => {
      const { status, data } = await get(path)
      expect({ path, status }).toEqual({ path, status: 200 })
      return data.entry
    }
    const german = "?locale=de-DE"

    const create = async (content: object) => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({ input: { type: "page", content, user_id: null } })
      return result.entry
    }
    const publish = async (id: string, revision = 1) => {
      const { result } = await storefrontStudioPublishEntryWorkflow(
        getContainer()
      ).run({ input: { id, revision, user_id: null } })
      return result.entry
    }
    const createLive = async (content: object) =>
      await publish((await create(content)).id)

    const setStoreLocales = async (...codes: string[]) => {
      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    }
    /** Changes German texts as Medusa's own screen does, without our checks. */
    const editInMedusa = async (
      id: string,
      translations: Record<string, string>
    ) => {
      const [found] = await medusa().listTranslations({
        reference_id: id,
        locale_code: "de-DE",
      })
      await medusa().updateTranslations({
        id: found.id,
        reference: found.reference,
        translations,
      })
    }

    const text = (value: string) => ({ value })
    const richText = (value: string) => ({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
    })
    const slugs = (entries: Row[]) => entries.map(({ slug }) => slug)
    const headings = ({ blocks }: Row) =>
      blocks.map(({ fields }: Row) => fields.heading)

    /** A page with everything in German but its SEO description. */
    const about = {
      title: "About us",
      slug: "about-us",
      fields: { seo_title: "About", seo_description: "Who we are" },
      translations: {
        "de-DE": {
          slug: "ueber-uns",
          title: text("Über uns"),
          fields: { seo_title: text("Über") },
        },
      },
      blocks: [
        {
          type: "hero",
          fields: {
            heading: "Hello",
            text: "Welcome",
            button_label: "Contact",
            button_link: "/contact",
          },
          translations: {
            "de-DE": {
              heading: text("Hallo"),
              button_label: text("Kontakt"),
              button_link: text("/kontakt"),
            },
          },
        },
        {
          type: "rich_text",
          fields: { content: JSON.stringify(richText("Since 1990")) },
          translations: {
            "de-DE": { content: text(JSON.stringify(richText("Seit 1990"))) },
          },
        },
      ],
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      ;[webshop, outlet] = ["Webshop", "Outlet"].map(
        (name) => channels.find((channel) => channel.name === name)!.id
      )
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [webshop, outlet] },
      })
      storefront = { headers: { "x-publishable-api-key": keys[0].token } }
      await setStoreLocales("fr-FR", "de-DE", "en-US")
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    describe("the language of the request", () => {
      it("gives the whole page in it, and the original where a text is missing", async () => {
        const entry = await createLive(about)
        const [hero, content] = entry.draft.blocks
        const alternates = [
          { locale: "en-US", slug: "about-us" },
          { locale: "de-DE", slug: "ueber-uns" },
          { locale: "fr-FR", slug: "about-us" },
        ]

        expect(await visit(`${PAGES}/ueber-uns${german}`)).toEqual({
          id: entry.id,
          type: "page",
          product_id: null,
          collection_id: null,
          category_id: null,
          locale: "de-DE",
          title: "Über uns",
          slug: "ueber-uns",
          alternates,
          published_at: entry.published_at,
          is_homepage: false,
          fields: {
            seo_title: "Über",
            seo_description: "Who we are",
            seo_image: null,
            hide_from_search: false,
          },
          blocks: [
            {
              id: hero.id,
              type: "hero",
              fields: {
                heading: "Hallo",
                text: "Welcome",
                image: null,
                button_label: "Kontakt",
                button_link: { url: "/kontakt" },
              },
            },
            {
              id: content.id,
              type: "rich_text",
              fields: { content: richText("Seit 1990") },
            },
          ],
        })

        const original = await visit(`${PAGES}/about-us`)
        expect(original).toMatchObject({
          locale: null,
          title: "About us",
          slug: "about-us",
          alternates,
          blocks: [
            { fields: { heading: "Hello", button_link: { url: "/contact" } } },
            { fields: { content: richText("Since 1990") } },
          ],
        })
        // On without a translation, and all of it is the original.
        expect(await visit(`${PAGES}/about-us?locale=fr-FR`)).toEqual({
          ...original,
          locale: "fr-FR",
        })
      })

      it("comes from the parameter, or else from the header", async () => {
        await createLive({ ...about, translations: {} })
        const localeOf = async (query: string, header?: string) => {
          const { status, data } = await get(
            `${PAGES}/about-us${query}`,
            header ? { "x-medusa-locale": header } : {}
          )
          expect(status).toBe(200)
          return data.entry.locale
        }

        expect(await localeOf("", "de-DE")).toBe("de-DE")
        expect(await localeOf("?locale=fr-FR", "de-DE")).toBe("fr-FR")
        // Also in another form than Medusa's own.
        expect(await localeOf("?locale=de-de")).toBe("de-DE")
        expect(await localeOf("", "FR-fr")).toBe("fr-FR")
        // The header of the list and of the homepage is read too.
        await storefrontStudioSetPlacementWorkflow(getContainer()).run({
          input: {
            role: "homepage",
            sales_channel_id: null,
            entry_id: (await visit(`${PAGES}/about-us`)).id,
          },
        })
        const header = { "x-medusa-locale": "de-DE" }
        expect((await get(HOME, header)).data.entry.locale).toBe("de-DE")
        expect((await get(PAGES, header)).data.entries).toMatchObject([
          { locale: "de-DE" },
        ])
        // As on Medusa's own routes, which answer with a 500 before 2.25.
        const twice = `${german}&locale=fr-FR`
        const { status } = await get(`/store/regions${twice}`)
        expect(status).toBeGreaterThanOrEqual(400)
        expect((await get(`${PAGES}/about-us${twice}`)).status).toBe(status)
      })

      it("is the original for one that the store does not have, and its own", async () => {
        await createLive({
          ...about,
          translations: {
            ...about.translations,
            // Kept, but never served.
            "en-US": { slug: "american", title: text("American") },
            "it-IT": { slug: "chi-siamo", title: text("Chi siamo") },
          },
        })
        const original = await visit(`${PAGES}/about-us`)
        expect(original.locale).toBeNull()

        for (const locale of ["it-IT", "en-US", "en-us", "nonsense", "%00"]) {
          const query = `?locale=${locale}`
          expect(await visit(`${PAGES}/about-us${query}`)).toEqual(original)
          expect((await get(`${PAGES}${query}`)).data).toEqual(
            (await get(PAGES)).data
          )
        }
        for (const path of ["chi-siamo?locale=it-IT", "american?locale=en-US"]) {
          expect((await get(`${PAGES}/${path}`)).status).toBe(404)
        }
      })

      it("shows a change to a translation when it is published", async () => {
        const { id, draft } = await createLive(about)
        const { "de-DE": translation } = about.translations
        await storefrontStudioSaveDraftWorkflow(getContainer()).run({
          input: {
            id,
            revision: 1,
            content: {
              ...about,
              translations: {
                "de-DE": { ...translation, title: text("Wir"), slug: "wir" },
              },
              blocks: draft.blocks,
            },
            user_id: null,
          },
        })
        expect(await visit(`${PAGES}/ueber-uns${german}`)).toMatchObject({
          title: "Über uns",
        })
        expect((await get(`${PAGES}/wir${german}`)).status).toBe(404)

        await publish(id, 2)

        expect(await visit(`${PAGES}/wir${german}`)).toMatchObject({
          title: "Wir",
        })
        expect((await get(`${PAGES}/ueber-uns${german}`)).status).toBe(404)
      })
    })

    describe("a translation that was changed in Medusa", () => {
      it("gives the original when it does not pass its field's check", async () => {
        const { id, draft } = await createLive(about)
        const [hero, content] = draft.blocks
        await editInMedusa(id, { title: "  " })
        await editInMedusa(hero.id!, {
          heading: "Moin",
          button_link: "javascript:alert(1)",
        })
        await editInMedusa(content.id!, { content: "<p>Seit 1990</p>" })

        const entry = await visit(`${PAGES}/ueber-uns${german}`)

        expect(entry).toMatchObject({
          locale: "de-DE",
          title: "About us",
          blocks: [
            {
              // One that passes is live at once.
              fields: { heading: "Moin", button_link: { url: "/contact" } },
            },
            { fields: { content: richText("Since 1990") } },
          ],
        })

        // The empty form only when the original does not pass either.
        await dbConnection.raw(
          "update storefront_studio_hero set button_link = ? where id = ?",
          ["javascript:alert(2)", hero.id]
        )
        await dbConnection.raw(
          "update storefront_studio_rich_text set content = ? where id = ?",
          ["{broken", content.id]
        )
        expect((await visit(`${PAGES}/ueber-uns${german}`)).blocks).toMatchObject(
          [{ fields: { button_link: null } }, { fields: { content: null } }]
        )
      })

      it("gives the original for a field that is switched off there", async () => {
        await createLive(about)
        const [{ id }] = await medusa().listTranslationSettings({
          entity_type: "storefront_studio_hero",
        })
        await medusa().updateTranslationSettings({ id, fields: ["heading"] })

        const { blocks } = await visit(`${PAGES}/ueber-uns${german}`)

        expect(blocks[0].fields).toMatchObject({
          heading: "Hallo",
          button_label: "Contact",
        })
      })
    })

    describe("an address", () => {
      it("leads to a page only in its own language", async () => {
        await createLive(about)
        const unknown = await get(`${PAGES}/nope`)

        for (const path of [
          // The original's, where the page has its own, and the other way round.
          `about-us${german}`,
          "ueber-uns",
          "ueber-uns?locale=fr-FR",
        ]) {
          const { status, data } = await get(`${PAGES}/${path}`)
          expect({ path, status, data }).toEqual({
            path,
            status: 404,
            data: unknown.data,
          })
        }
      })

      it("can be another page's in another language", async () => {
        await createLive(about)
        await createLive({
          title: "Team",
          slug: "team",
          translations: { "de-DE": { slug: "about-us" } },
        })

        expect((await visit(`${PAGES}/about-us`)).title).toBe("About us")
        expect(await visit(`${PAGES}/about-us${german}`)).toMatchObject({
          title: "Team",
          slug: "about-us",
          alternates: [
            { locale: "en-US", slug: "team" },
            { locale: "de-DE", slug: "about-us" },
            { locale: "fr-FR", slug: "team" },
          ],
        })
      })

      it("can be the same as the original's, on purpose", async () => {
        await createLive({
          title: "Blog",
          slug: "blog",
          translations: { "de-DE": { slug: "blog" } },
        })

        expect((await visit(`${PAGES}/blog${german}`)).slug).toBe("blog")
      })

      it("has to be told apart by channel in its own language", async () => {
        const inChannel = (title: string, slug: string, channel: string) => ({
          title,
          slug,
          sales_channel_ids: [channel],
          translations: { "de-DE": { slug: "ueber-uns" } },
        })
        await createLive(inChannel("Webshop", "web", webshop))
        await createLive(inChannel("Outlet", "outlet", outlet))

        const { status, data } = await get(`${PAGES}/ueber-uns${german}`)
        expect(status).toBe(400)
        expect(data.code).toBe("sales_channel_required")
        for (const [channel, title] of [
          [webshop, "Webshop"],
          [outlet, "Outlet"],
        ]) {
          const query = `${german}&sales_channel_id=${channel}`
          expect((await visit(`${PAGES}/ueber-uns${query}`)).title).toBe(title)
        }
        const other = await get(
          `${PAGES}/web${german}&sales_channel_id=${outlet}`
        )
        expect(other.status).toBe(404)
      })
    })

    describe("a language that is off for a page", () => {
      const off = {
        ...about,
        translations: {
          "de-DE": { ...about.translations["de-DE"], is_enabled: false },
          "fr-FR": { is_enabled: false },
        },
      }

      it("gives the usual 404 at both addresses, and is no alternate", async () => {
        await createLive(off)
        const unknown = await get(`${PAGES}/nope`)

        for (const path of [
          `ueber-uns${german}`,
          `about-us${german}`,
          "about-us?locale=fr-FR",
        ]) {
          const { status, data } = await get(`${PAGES}/${path}`)
          expect({ path, status, data }).toEqual({
            path,
            status: 404,
            data: unknown.data,
          })
        }
        expect(await visit(`${PAGES}/about-us`)).toMatchObject({
          title: "About us",
          alternates: [{ locale: "en-US", slug: "about-us" }],
        })
      })

      it("leaves the page out of the list and its count", async () => {
        await createLive({ title: "First", slug: "first" })
        await createLive(off)
        await createLive({
          title: "Last",
          slug: "last",
          translations: { "de-DE": { slug: "letzte", title: text("Letzte") } },
        })
        const list = async (query: string) =>
          (await get(`${PAGES}${query}`)).data

        const all = await list("")
        expect(all.count).toBe(3)
        expect(slugs(all.entries)).toEqual(["last", "about-us", "first"])

        const inGerman = await list(german)
        expect(inGerman.count).toBe(2)
        expect(inGerman.entries).toMatchObject([
          {
            locale: "de-DE",
            title: "Letzte",
            slug: "letzte",
            alternates: [
              { locale: "en-US", slug: "last" },
              { locale: "de-DE", slug: "letzte" },
              { locale: "fr-FR", slug: "last" },
            ],
          },
          { locale: "de-DE", title: "First", slug: "first" },
        ])
        // The pages of the list are cut after the filter.
        const second = await list(`${german}&limit=1&offset=1`)
        expect(second.count).toBe(2)
        expect(slugs(second.entries)).toEqual(["first"])
      })

      it("shows the homepage in the original", async () => {
        const { id } = await createLive(off)
        await storefrontStudioSetPlacementWorkflow(getContainer()).run({
          input: { role: "homepage", sales_channel_id: null, entry_id: id },
        })

        const home = await visit(`${HOME}${german}`)

        expect(home).toMatchObject({
          locale: null,
          title: "About us",
          slug: "about-us",
          is_homepage: true,
          alternates: [{ locale: "en-US", slug: "about-us" }],
        })
        expect(headings(home)[0]).toBe("Hello")
        expect(home).toEqual(await visit(HOME))
        // Only there: elsewhere it is a page like any other.
        expect((await get(`${PAGES}/about-us${german}`)).status).toBe(404)
        expect((await get(`${PAGES}${german}`)).data.count).toBe(0)
      })
    })

    it("fails when Medusa's texts cannot be read, but not for the original", async () => {
      const { id } = await createLive(about)
      await storefrontStudioSetPlacementWorkflow(getContainer()).run({
        input: { role: "homepage", sales_channel_id: null, entry_id: id },
      })
      const listTranslations = jest
        .spyOn(medusa(), "listTranslations")
        .mockRejectedValue(new Error("Secret detail"))

      for (const path of [`${PAGES}/ueber-uns`, PAGES, HOME]) {
        const { status, data } = await get(`${path}${german}`)
        expect({ path, status }).toEqual({ path, status: 500 })
        expect(data).not.toHaveProperty("entry")
        expect(data).not.toHaveProperty("entries")
        expect(JSON.stringify(data)).not.toContain("Secret detail")
      }
      expect(listTranslations).toHaveBeenCalledTimes(3)

      for (const path of [`${PAGES}/about-us`, PAGES, HOME]) {
        const { status } = await get(path)
        expect({ path, status }).toEqual({ path, status: 200 })
      }
      expect(listTranslations).toHaveBeenCalledTimes(3)
    })

    it("has the homepage in a language that is on", async () => {
      const { id } = await createLive(about)
      await storefrontStudioSetPlacementWorkflow(getContainer()).run({
        input: { role: "homepage", sales_channel_id: null, entry_id: id },
      })

      const home = await visit(`${HOME}${german}`)

      expect(home).toMatchObject({
        locale: "de-DE",
        title: "Über uns",
        slug: "ueber-uns",
        is_homepage: true,
      })
      expect(home).toEqual(await visit(`${PAGES}/ueber-uns${german}`))
    })

    it("stops serving a language that the store removed, until it is back", async () => {
      await createLive(about)
      const before = await visit(`${PAGES}/ueber-uns${german}`)

      await setStoreLocales("fr-FR", "en-US")

      expect((await get(`${PAGES}/ueber-uns${german}`)).status).toBe(404)
      expect(await visit(`${PAGES}/about-us${german}`)).toMatchObject({
        locale: null,
        title: "About us",
        alternates: [
          { locale: "en-US", slug: "about-us" },
          { locale: "fr-FR", slug: "about-us" },
        ],
      })
      // Medusa still has the texts.
      expect(
        await medusa().listTranslations({ locale_code: "de-DE" })
      ).not.toHaveLength(0)

      await setStoreLocales("fr-FR", "de-DE", "en-US")

      expect(await visit(`${PAGES}/ueber-uns${german}`)).toEqual(before)
    })

    it("shows a block in its languages, the original included", async () => {
      const hero = (heading: string, locales: string[] | null) => ({
        type: "hero",
        locales,
        fields: { heading },
      })
      await createLive({
        title: "About",
        slug: "about",
        blocks: [
          hero("all", null),
          hero("original", ["original"]),
          hero("German", ["de-DE"]),
          hero("original and French", ["original", "fr-FR"]),
          hero("none", []),
        ],
      })
      const shown = async (query: string) =>
        headings(await visit(`${PAGES}/about${query}`))

      const original = ["all", "original", "original and French"]
      expect(await shown("")).toEqual(original)
      expect(await shown("?locale=en-US")).toEqual(original)
      expect(await shown("?locale=it-IT")).toEqual(original)
      expect(await shown(german)).toEqual(["all", "German"])
      expect(await shown("?locale=fr-FR")).toEqual([
        "all",
        "original and French",
      ])
    })

    it("names the original with null when defaultLocale is not set", async () => {
      await createLive(about)
      jest
        .spyOn(
          getContainer().resolve<StorefrontStudioService>(
            STOREFRONT_STUDIO_MODULE
          ),
          "getDefaultLocale"
        )
        .mockResolvedValue(null)

      const alternates = [
        { locale: null, slug: "about-us" },
        { locale: "de-DE", slug: "ueber-uns" },
        // A language like any other then.
        { locale: "en-US", slug: "about-us" },
        { locale: "fr-FR", slug: "about-us" },
      ]
      expect(await visit(`${PAGES}/about-us`)).toMatchObject({
        locale: null,
        alternates,
      })
      expect(await visit(`${PAGES}/about-us?locale=en-US`)).toMatchObject({
        locale: "en-US",
        alternates,
      })
      expect((await get(PAGES)).data.entries).toMatchObject([{ alternates }])
    })
  },
})
