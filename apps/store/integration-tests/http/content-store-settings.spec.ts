/** Site settings as a storefront gets them. */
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
  storefrontStudioDeleteEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioSaveImageWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const SETTINGS = "/store/content/settings"
const ENTRIES = "/store/content/entries"
const DE = "de-DE"
const GERMAN = `?locale=${DE}`

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Storefront = { headers: Record<string, string> }
    /** The ids of three sales channels. */
    let webshop: string
    let outlet: string
    let wholesale: string
    /** Its key has the webshop only. */
    let storefront: Storefront
    /** Its key has the webshop and the outlet. */
    let several: Storefront

    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const get = async (
      path: string,
      { headers }: Partial<Storefront> = storefront,
      more: Record<string, string> = {}
    ): Promise<Row> =>
      await api
        .get(path, { headers: { ...headers, ...more } })
        .catch(({ response }) => response)
    /** The settings that a storefront gets, which have to be there. */
    const visit = async (query = "", from = storefront): Promise<Row> => {
      const { status, data } = await get(`${SETTINGS}${query}`, from)
      expect({ query, status }).toEqual({ query, status: 200 })
      expect(Object.keys(data)).toEqual(["entry"])
      return data.entry
    }
    /** The name in the settings, or the error's status. */
    const nameOf = async (from: Storefront, query = "") => {
      const { status, data } = await get(`${SETTINGS}${query}`, from)
      return status === 200 ? data.entry.fields.site_name : status
    }
    const inChannel = (id: string) => `?sales_channel_id=${id}`

    /** A new set, which is only a draft. */
    const create = async (
      sales_channel_id: string | null,
      content: object
    ): Promise<string> => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({ input: { type: "settings", sales_channel_id, user_id: null } })
      await save(result.entry.id, 1, content)
      return result.entry.id
    }
    const save = async (id: string, revision: number, content: object) => {
      const { result } = await storefrontStudioSaveDraftWorkflow(
        getContainer()
      ).run({ input: { id, revision, content, user_id: null } })
      return result.entry
    }
    const publish = async (id: string, revision = 2) => {
      const { result } = await storefrontStudioPublishEntryWorkflow(
        getContainer()
      ).run({ input: { id, revision, user_id: null } })
      return result.entry
    }
    const createLive = async (
      sales_channel_id: string | null,
      content: object
    ) => await publish(await create(sales_channel_id, content))
    const named = (site_name: string) => ({ fields: { site_name } })

    const text = (value: string) => ({ value })
    const link = (network: string, url: string, german?: string) => ({
      fields: { network, link: url },
      translations: german ? { [DE]: { link: text(german) } } : {},
    })
    /** Adds an image without a file: this is not about files. */
    const addImage = async (name: string): Promise<string> =>
      (
        await getContainer()
          .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
          .createImage({
            id: `sfimage_${name}`,
            file_id: `file_${name}`,
            url: `https://files.example.com/${name}.png`,
            name,
            type: "image/png",
            size: 70,
            width: 300,
            height: 200,
            created_by: null,
          })
      ).id
    /** An image of `addImage` as a storefront gets it. */
    const shown = (name: string, alt = "") => ({
      url: `https://files.example.com/${name}.png`,
      alt,
      width: 300,
      height: 200,
    })

    const setStoreLocales = async (...codes: string[]) => {
      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    }
    /** Changes German texts as Medusa's own screen does, without our checks. */
    const editInMedusa = async (
      reference_id: string,
      translations: Record<string, string>
    ) => {
      const [{ id, reference }] = await medusa().listTranslations({
        reference_id,
        locale_code: DE,
      })
      await medusa().updateTranslations({ id, reference, translations })
    }

    const createStorefront = async (...channelIds: string[]) => {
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
      storefront = await createStorefront(webshop)
      several = await createStorefront(webshop, outlet)
      await setStoreLocales("en-US", DE, "fr-FR")
    })

    it("answers the usual 404 without a live set", async () => {
      const unknown = await get(`${ENTRIES}/page/nope`)
      expect(unknown.status).toBe(404)
      const isMissing = async () => {
        const { status, data } = await get(SETTINGS)
        expect({ status, data }).toEqual({ status: 404, data: unknown.data })
      }

      await isMissing()
      const id = await create(null, named("Shop"))
      await isMissing()
      // The channel's own is a draft too.
      await create(webshop, named("Webshop"))
      await isMissing()

      await publish(id)
      expect(await nameOf(storefront)).toBe("Shop")
    })

    it("returns the default set in the form of every entry", async () => {
      const logo = await addImage("logo")
      const entry = await createLive(null, {
        fields: {
          site_name: "Shop",
          logo,
          footer_text: "Linen\nsince 1990",
          email: "hello@example.com",
          social_links: [
            link("x", "https://x.example.com"),
            link("other", "/blog"),
          ],
          seo_title: "Shop for linen",
        },
      })
      const [first, second] = entry.draft.fields.social_links as Row[]

      const { status, data } = await get(SETTINGS)

      expect(status).toBe(200)
      expect(data).toEqual({
        entry: {
          id: entry.id,
          type: "settings",
          product_id: null,
          collection_id: null,
          category_id: null,
          locale: null,
          title: "",
          slug: "",
          alternates: [
            { locale: "en-US", slug: "" },
            { locale: DE, slug: "" },
            { locale: "fr-FR", slug: "" },
          ],
          published_at: entry.published_at,
          is_homepage: false,
          fields: {
            site_name: "Shop",
            logo: shown("logo"),
            footer_text: "Linen\nsince 1990",
            email: "hello@example.com",
            phone: "",
            announcement: "",
            social_links: [
              {
                id: first.id,
                fields: { network: "x", link: { url: "https://x.example.com" } },
              },
              {
                id: second.id,
                fields: { network: "other", link: { url: "/blog" } },
              },
            ],
            seo_title: "Shop for linen",
            seo_description: "",
            seo_image: null,
          },
          blocks: [],
        },
      })

      // A draft is not shown, and the order of the links is part of it.
      await save(entry.id, 2, {
        fields: { site_name: "Shop", social_links: [second, first] },
      })
      expect(await visit()).toEqual(data.entry)
      await publish(entry.id, 3)
      const { fields } = await visit()
      expect(fields.social_links.map(({ id }: Row) => id)).toEqual([
        second.id,
        first.id,
      ])
      expect(fields.logo).toBeNull()
    })

    it("is the channel's own set from its first publish until it is deleted", async () => {
      await createLive(null, {
        fields: {
          site_name: "Shop",
          email: "hello@example.com",
          social_links: [link("x", "https://x.example.com")],
        },
      })
      const byDefault = await visit()
      const other = await createStorefront(outlet)

      const id = await create(webshop, named("Webshop"))
      expect(await visit()).toEqual(byDefault)

      await publish(id)
      const own = await visit()
      expect(own.id).toBe(id)
      // Not filled in from the default.
      expect(own.fields).toMatchObject({
        site_name: "Webshop",
        email: "",
        social_links: [],
      })
      expect(await visit("", other)).toEqual(byDefault)
      for (const channel of [webshop, outlet]) {
        expect(JSON.stringify(own)).not.toContain(channel)
      }

      await storefrontStudioDeleteEntryWorkflow(getContainer()).run({
        input: { id },
      })
      expect(await visit()).toEqual(byDefault)
    })

    it("needs no default set for a channel with its own", async () => {
      await createLive(webshop, named("Webshop"))

      expect(await nameOf(storefront)).toBe("Webshop")
      expect(await nameOf(await createStorefront(outlet))).toBe(404)
    })

    it("is the default for a key with several channels that names none", async () => {
      await createLive(webshop, named("Webshop"))
      expect(await nameOf(several)).toBe(404)
      expect(await nameOf(several, inChannel(outlet))).toBe(404)

      await createLive(null, named("Shop"))

      expect(await nameOf(several)).toBe("Shop")
      expect(await nameOf(several, inChannel(webshop))).toBe("Webshop")
      expect(await nameOf(several, inChannel(outlet))).toBe("Shop")
    })

    it("takes the key and the channel as the other routes do", async () => {
      await createLive(null, named("Shop"))
      await createLive(wholesale, named("Wholesale"))

      expect((await get(SETTINGS, {})).status).toBe(400)
      expect((await get(SETTINGS, await createStorefront())).data).toEqual({
        type: "invalid_data",
        message: "The publishable key has no sales channel.",
      })
      for (const query of [
        inChannel(wholesale),
        inChannel("sc_unknown"),
        inChannel(""),
        `?sales_channel=${webshop}`,
      ]) {
        const { status, data } = await get(`${SETTINGS}${query}`, several)
        expect({ query, status }).toEqual({ query, status: 400 })
        expect(JSON.stringify(data)).not.toContain("Wholesale")
      }
    })

    it("is on no other route", async () => {
      const { id } = await createLive(null, named("Shop"))
      const unknown = await get(`${ENTRIES}/page/nope`)

      for (const path of [
        `${ENTRIES}/settings`,
        `${ENTRIES}/settings/settings`,
        `${ENTRIES}/settings/${id}`,
        `/store/content/products/${id}`,
        "/store/content/home",
      ]) {
        const { status, data } = await get(path)
        expect({ path, status, data }).toEqual({
          path,
          status: 404,
          data: unknown.data,
        })
      }
    })

    describe("in a language", () => {
      const translated = async (german: object = {}) => {
        const logo = await addImage("logo")
        const logoDe = await addImage("logo-de")
        const seoImage = await addImage("share")
        await storefrontStudioSaveImageWorkflow(getContainer()).run({
          input: { id: seoImage, alt: "Linen", translations: { [DE]: "Leinen" } },
        })
        return await createLive(null, {
          fields: {
            site_name: "Shop",
            logo,
            footer_text: "Since 1990",
            social_links: [
              link("x", "https://x.example.com", "https://de.example.com"),
              link("other", "/blog"),
            ],
            seo_image: seoImage,
          },
          translations: {
            [DE]: {
              fields: { site_name: text("Laden"), logo: text(logoDe) },
              ...german,
            },
          },
        })
      }
      const urls = ({ fields }: Row) =>
        fields.social_links.map(({ fields }: Row) => fields.link?.url)

      it("has the original where a text is missing", async () => {
        const { id } = await translated()
        const original = await visit()
        expect(original).toMatchObject({
          locale: null,
          fields: {
            site_name: "Shop",
            logo: shown("logo"),
            seo_image: shown("share", "Linen"),
          },
        })
        expect(urls(original)).toEqual(["https://x.example.com", "/blog"])

        const german = await visit(GERMAN)
        expect(german).toMatchObject({
          id,
          locale: DE,
          title: "",
          slug: "",
          alternates: original.alternates,
          fields: {
            site_name: "Laden",
            logo: shown("logo-de"),
            footer_text: "Since 1990",
            seo_image: shown("share", "Leinen"),
          },
        })
        expect(urls(german)).toEqual(["https://de.example.com", "/blog"])
        // The items are the same ones in every language.
        const ids = ({ fields }: Row) =>
          fields.social_links.map(({ id }: Row) => id)
        expect(ids(german)).toEqual(ids(original))

        const byHeader = await get(SETTINGS, storefront, {
          "x-medusa-locale": DE,
        })
        expect(byHeader.data.entry).toEqual(german)
        // On without any translation.
        expect(await visit("?locale=fr-FR")).toEqual({
          ...original,
          locale: "fr-FR",
        })
        // That of the original, and one that the store does not have.
        for (const locale of ["en-US", "it-IT"]) {
          expect(await visit(`?locale=${locale}`)).toEqual(original)
        }
      })

      it("is there in the original where the language is off", async () => {
        await translated({ is_enabled: false })

        const german = await visit(GERMAN)

        expect(german).toEqual(await visit())
        expect(german).toMatchObject({
          locale: null,
          alternates: [
            { locale: "en-US", slug: "" },
            { locale: "fr-FR", slug: "" },
          ],
          fields: { site_name: "Shop", seo_image: shown("share", "Linen") },
        })
        expect(urls(german)).toEqual(["https://x.example.com", "/blog"])
      })

      it("is the channel's own also where the language is off for it", async () => {
        await translated()
        await createLive(webshop, {
          ...named("Webshop"),
          translations: { [DE]: { is_enabled: false } },
        })

        expect(await visit(GERMAN)).toMatchObject({
          locale: null,
          fields: { site_name: "Webshop" },
        })
      })

      it("is in the original once the store has removed the language", async () => {
        await translated()
        const before = await visit(GERMAN)

        await setStoreLocales("en-US", "fr-FR")

        const after = await visit(GERMAN)
        expect(after).toEqual(await visit())
        expect(after).toMatchObject({
          locale: null,
          alternates: [
            { locale: "en-US", slug: "" },
            { locale: "fr-FR", slug: "" },
          ],
          fields: { site_name: "Shop" },
        })

        await setStoreLocales("en-US", DE, "fr-FR")
        expect(await visit(GERMAN)).toEqual(before)
      })

      it("has the original for a value that was broken in Medusa's screen", async () => {
        const { id, draft } = await translated()
        const [social] = draft.fields.social_links as Row[]
        const { rows } = await dbConnection.raw(
          "select id from storefront_studio_settings where entry_id = ?",
          [id]
        )
        await editInMedusa(rows[0].id, {
          site_name: "  ",
          footer_text: "Seit 1990",
          logo: "sfimage_unknown",
        })
        await editInMedusa(social.id, { link: "javascript:alert(1)" })

        const german = await visit(GERMAN)

        expect(german).toMatchObject({
          locale: DE,
          fields: {
            site_name: "Shop",
            // One that passes is live at once.
            footer_text: "Seit 1990",
            logo: shown("logo"),
          },
        })
        expect(urls(german)).toEqual(["https://x.example.com", "/blog"])

        // The empty form only when the original does not pass either.
        await dbConnection.raw(
          "update storefront_studio_social_link set link = ? where id = ?",
          ["javascript:alert(2)", social.id]
        )
        const links = (await visit(GERMAN)).fields.social_links
        expect(links[0]).toEqual({
          id: social.id,
          fields: { network: "x", link: null },
        })
      })
    })

    it("is never half old and half new", async () => {
      const { id } = await createLive(null, {
        fields: { site_name: "Old", social_links: [link("x", "/old")] },
      })
      const shownNow = ({ fields }: Row) => [
        fields.site_name,
        fields.social_links[0].fields.link.url,
      ]

      // It has found the settings and waits for their links.
      const editor = await dbConnection.transaction()
      await editor.raw(
        "lock table storefront_studio_social_link in access exclusive mode"
      )
      const started = visit()
      let waiting = 0
      for (let tries = 0; waiting < 1 && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        waiting = rows[0].count
      }
      for (const sql of [
        "update storefront_studio_settings set site_name = 'New' where entry_id = ?",
        "update storefront_studio_social_link set link = '/new' where entry_id = ?",
      ]) {
        await editor.raw(sql, [id])
      }
      await editor.commit()

      const entry = await started
      expect(waiting).toBe(1)
      expect(shownNow(entry)).toEqual(["Old", "/old"])
      expect(shownNow(await visit())).toEqual(["New", "/new"])
    })
  },
})
