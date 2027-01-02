import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import { rowsOf } from "../rows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    let admin: { headers: Record<string, string> }

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string) =>
      await api.get(`${URL}${path}`, admin).catch(({ response }) => response)
    const post = async (path: string, body: object) =>
      await api
        .post(`${URL}${path}`, body, admin)
        .catch(({ response }) => response)

    /** Creates a page and returns the answer, with its warnings. */
    const create = async (body: object = {}) => {
      const { status, data } = await post("", { type: "page", ...body })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data
    }

    const setStoreLocales = async (...codes: string[]) => {
      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    }

    const text = (value: string, original?: string) => ({
      value,
      ...(original !== undefined && { original }),
    })

    beforeEach(async () => {
      const email = "anna@example.com"
      const password = "supersecret"
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } })
      await createUserAccountWorkflow(getContainer()).run({
        input: { authIdentityId: authIdentity!.id, userData: { email } },
      })
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      })
      admin = { headers: { authorization: `Bearer ${data.token}` } }
      await setStoreLocales("de-DE", "fr-FR", "en-US")
    })

    describe("a draft", () => {
      it("keeps its translations, with the original filled in", async () => {
        const { entry, warnings } = await create({
          title: "About us",
          slug: "about-us",
          fields: { seo_title: "About" },
          translations: {
            "de-DE": {
              slug: "ueber-uns",
              title: text("Über uns"),
              fields: { seo_title: text("Über", "An old wording") },
            },
            "fr-FR": { is_enabled: false },
          },
          blocks: [
            {
              type: "hero",
              fields: { heading: "Hello" },
              translations: { "de-DE": { heading: text("Hallo") } },
            },
          ],
        })

        expect(warnings).toEqual([])
        expect(entry.draft.translations).toEqual({
          "de-DE": {
            is_enabled: true,
            slug: "ueber-uns",
            title: { value: "Über uns", original: "About us" },
            fields: { seo_title: { value: "Über", original: "An old wording" } },
          },
          "fr-FR": { is_enabled: false, slug: "", fields: {} },
        })
        expect(entry.draft.blocks[0].translations).toEqual({
          "de-DE": { heading: { value: "Hallo", original: "Hello" } },
        })
        expect((await get(`/${entry.id}`)).data.entry).toEqual(entry)
        expect((await get("")).data.entries[0].draft).not.toHaveProperty(
          "translations"
        )
      })

      it("tells which translations are out of date", async () => {
        const { entry } = await create({
          title: "About us",
          translations: { "de-DE": { title: text("Über uns") } },
        })
        const { translations } = entry.draft

        // The original changes, and the translation is sent back as it was.
        const changed = await post(`/${entry.id}`, {
          revision: 1,
          title: "About our shop",
          translations,
        })
        expect(changed.data.entry.draft).toMatchObject({
          title: "About our shop",
          translations: {
            "de-DE": { title: { value: "Über uns", original: "About us" } },
          },
        })

        // "Still correct": the translation is sent without its original.
        const confirmed = await post(`/${entry.id}`, {
          revision: 2,
          title: "About our shop",
          translations: { "de-DE": { title: text("Über uns") } },
        })
        expect(confirmed.data.entry.draft.translations["de-DE"].title).toEqual({
          value: "Über uns",
          original: "About our shop",
        })
      })

      it("is refused with every problem of its translations", async () => {
        const { entry } = await create({ blocks: [{ type: "hero" }] })
        const [{ id }] = entry.draft.blocks

        const { status, data } = await post(`/${entry.id}`, {
          revision: 1,
          translations: {
            "de-DE": {
              slug: "Über uns",
              fields: { hide_from_search: { value: true } },
            },
          },
          blocks: [
            {
              id,
              type: "hero",
              translations: {
                "de-DE": { button_link: text("javascript:alert(1)") },
              },
            },
          ],
        })

        expect(status).toBe(400)
        expect(data).toMatchObject({
          type: "invalid_data",
          code: "invalid_content",
        })
        expect(data.errors.map(({ path, code }) => [path, code])).toEqual([
          ["translations.de-DE.slug", "invalid_slug"],
          ["translations.de-DE.fields.hide_from_search", "not_translatable"],
          [`blocks.${id}.translations.de-DE.button_link`, "invalid_link"],
        ])
        expect((await get(`/${entry.id}`)).data.entry).toEqual(entry)
      })

      it("takes codes in another case", async () => {
        const { entry, warnings } = await create({
          translations: { "de-de": { slug: "ueber-uns" } },
          blocks: [
            {
              type: "hero",
              locales: ["FR-fr", "original"],
              translations: { "DE-DE": { heading: text("Hallo") } },
            },
          ],
        })

        expect(warnings).toEqual([])
        expect(entry.draft).toMatchObject({
          translations: { "de-DE": { slug: "ueber-uns" } },
          blocks: [
            {
              locales: ["fr-FR", "original"],
              translations: { "de-DE": { heading: { value: "Hallo" } } },
            },
          ],
        })
      })

      it("stored before there were translations has none", async () => {
        const { entry } = await create({
          title: "Old",
          blocks: [{ type: "hero", fields: { heading: "Hello" } }],
        })
        await dbConnection.raw(
          `update storefront_studio_entry_version
           set content = (content - 'translations')
             || jsonb_build_object('blocks', jsonb_build_array(
                  (content->'blocks'->0) - 'translations'))`
        )
        const [{ content }] =
          await service().listStorefrontStudioEntryVersions()
        expect(content).not.toHaveProperty("translations")
        expect(content.blocks[0]).not.toHaveProperty("translations")

        expect((await get(`/${entry.id}`)).data.entry).toEqual(entry)
        const { data } = await post(`/${entry.id}/duplicate`, {})
        expect(data.entry.draft).toMatchObject({
          translations: {},
          blocks: [{ translations: {} }],
        })
      })
    })

    describe("a language", () => {
      it("that the store does not have is kept, with a warning", async () => {
        const translations = {
          "it-IT": {
            is_enabled: true,
            slug: "chi-siamo",
            title: { value: "Chi siamo", original: "About us" },
            fields: {},
          },
        }
        const { entry, warnings } = await create({
          title: "About us",
          translations,
          blocks: [
            {
              type: "hero",
              locales: ["it-IT", "original"],
              translations: {
                "it-IT": { heading: text("Ciao") },
                "es-ES": { heading: text("Hola") },
              },
            },
            {
              type: "hero",
              translations: { "es-ES": { heading: text("Hola") } },
            },
          ],
        })
        const [{ id }] = entry.draft.blocks

        // One for each language, and one for a block that is limited to it.
        expect(warnings).toEqual(
          [
            "translations.it-IT",
            `blocks.${id}.translations.es-ES`,
            `blocks.${id}.locales`,
          ].map((path) => ({
            path,
            code: "unknown_locale",
            message: expect.any(String),
          }))
        )
        expect(entry.draft.translations).toEqual(translations)

        // The store's languages are read again for every request.
        await setStoreLocales("it-IT", "es-ES")
        const { title, blocks } = entry.draft
        const again = await post(`/${entry.id}`, {
          revision: 1,
          title,
          translations,
          blocks,
        })
        expect(again.data.warnings).toEqual([])
      })

      it("that the original is in gives a warning of its own", async () => {
        const { entry, warnings } = await create({
          translations: { "en-US": { title: text("About us") } },
          blocks: [{ type: "hero", locales: ["en-US"] }],
        })
        const [{ id }] = entry.draft.blocks

        expect(warnings).toMatchObject([
          { path: "translations.en-US", code: "original_locale" },
          { path: `blocks.${id}.locales`, code: "original_locale" },
        ])
        expect(entry.draft.translations).toHaveProperty(["en-US"])
      })
    })

    describe("a block that names the original", () => {
      it("is shown in it, and one without it is not", async () => {
        const hero = (heading: string, locales: string[]) => ({
          type: "hero",
          locales,
          fields: { heading },
          translations: { "de-DE": { heading: text("Hallo") } },
        })
        const { entry } = await create({
          title: "About us",
          slug: "about-us",
          translations: { "de-DE": { title: text("Über uns") } },
          blocks: [
            hero("German", ["de-DE"]),
            hero("Both", ["original", "de-DE"]),
          ],
        })
        const published = await post(`/${entry.id}/publish`, { revision: 1 })
        expect(published.status).toBe(200)

        const container = getContainer()
        const channel = await container
          .resolve(Modules.SALES_CHANNEL)
          .createSalesChannels({ name: "Web" })
        const { result: keys } = await createApiKeysWorkflow(container).run({
          input: {
            api_keys: [{ title: "Web", type: "publishable", created_by: "" }],
          },
        })
        await linkSalesChannelsToApiKeyWorkflow(container).run({
          input: { id: keys[0].id, add: [channel.id] },
        })
        const { data } = await api.get("/store/content/entries/page/about-us", {
          headers: { "x-publishable-api-key": keys[0].token },
        })

        // The request names no language.
        expect(data.entry).toMatchObject({
          title: "About us",
          blocks: [{ fields: { heading: "Both" } }],
        })
        expect(data.entry.blocks).toHaveLength(1)
      })
    })

    describe("a version", () => {
      it("has the translations, and a restore brings them back", async () => {
        const { entry } = await create({
          title: "About us",
          slug: "about-us",
          translations: {
            "de-DE": { slug: "ueber-uns", title: text("Über uns", "About") },
            "it-IT": { title: text("Chi siamo") },
          },
          blocks: [
            {
              type: "hero",
              fields: { heading: "Hello" },
              translations: { "de-DE": { heading: text("Hallo") } },
            },
          ],
        })
        const { translations, blocks } = entry.draft
        await post(`/${entry.id}/publish`, { revision: 1 })
        await post(`/${entry.id}`, { revision: 1, title: "Empty" })

        const { version } = (await get(`/${entry.id}/versions/1`)).data
        expect(version).toMatchObject({ translations, blocks })

        const { status, data } = await post(`/${entry.id}/versions/1/restore`, {
          revision: 2,
        })
        expect(status).toBe(200)
        expect(data.entry.draft.translations).toEqual(translations)
        expect(data.entry.draft.blocks).toEqual(blocks)
        expect(data.warnings).toMatchObject([
          { path: "translations.it-IT", code: "unknown_locale" },
        ])
      })
    })

    describe("a copy", () => {
      it("has the translations, with free addresses", async () => {
        const { entry } = await create({
          title: "About us",
          slug: "about",
          translations: {
            "de-DE": {
              is_enabled: false,
              slug: "ueber-uns",
              title: text("Über uns"),
            },
            "fr-FR": { title: text("À propos", "An old wording") },
          },
          blocks: [
            {
              type: "hero",
              fields: { heading: "Hello" },
              translations: { "de-DE": { heading: text("Hallo") } },
            },
          ],
        })
        // Live addresses count too, also those of a language alone.
        const other = await create()
        await rowsOf(service(), "EntryLocale").create({
          entry_id: other.entry.id,
          locale: "de-DE",
          slug: "ueber-uns-copy-2",
        })
        // In French, this copy's address would be the other page's.
        await create({ translations: { "fr-FR": { slug: "about-copy" } } })

        const first = (await post(`/${entry.id}/duplicate`, {})).data.entry
        const second = (await post(`/${entry.id}/duplicate`, {})).data.entry

        expect(first.draft).toMatchObject({
          title: "About us (copy)",
          slug: "about-copy-2",
        })
        expect(first.draft.translations).toEqual({
          "de-DE": {
            is_enabled: false,
            slug: "ueber-uns-copy",
            // As up to date as it was, although the title has "(copy)" now.
            title: { value: "Über uns", original: "About us (copy)" },
            fields: {},
          },
          "fr-FR": {
            is_enabled: true,
            slug: "",
            title: { value: "À propos", original: "An old wording" },
            fields: {},
          },
        })
        expect(first.draft.blocks[0].translations).toEqual(
          entry.draft.blocks[0].translations
        )
        expect(second.draft).toMatchObject({
          slug: "about-copy-3",
          translations: { "de-DE": { slug: "ueber-uns-copy-3" } },
        })
      })
    })
  },
})
