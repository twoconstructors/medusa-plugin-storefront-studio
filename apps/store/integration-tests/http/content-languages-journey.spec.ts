import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const PLACEMENTS = "/admin/content/placements"
const STORE = "/store/content"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Config = { headers: Record<string, string> }
    type Row = Record<string, any>
    let admin: Config
    let storefront: Config

    /** What an admin route answers to a request that has to succeed. */
    const post = async (path: string, body: object = {}): Promise<Row> =>
      (await api.post(path, body, admin)).data
    /** The error of a request that has to be refused. */
    const refused = async (request: Promise<unknown>) =>
      await request.then(
        () => {
          throw new Error("The request was not refused.")
        },
        ({ response }) => ({ status: response.status, ...response.data })
      )

    /** What a visitor gets: the entry, or the error's status. */
    const visit = async (path: string, locale?: string) =>
      await api
        .get(`${STORE}${path}${locale ? `?locale=${locale}` : ""}`, storefront)
        .then(
          ({ data }) => data.entry,
          ({ response }) => response.status
        )
    const page = (slug: string) => `/entries/page/${slug}`
    /** The addresses in the list, and what it says is their number. */
    const sitemap = async (locale?: string) => {
      const query = locale ? `?locale=${locale}` : ""
      const { data } = await api.get(
        `${STORE}/entries/page${query}`,
        storefront
      )
      expect(data.count).toBe(data.entries.length)
      return data.entries.map(({ slug }: Row) => slug).sort()
    }

    /** Chooses the store's languages, as an admin does in Medusa. */
    const setStoreLocales = async (...codes: string[]) => {
      const { stores } = (await api.get("/admin/stores", admin)).data
      await post(`/admin/stores/${stores[0].id}`, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    }
    /** Changes a text in Medusa's own screen. */
    const editInMedusa = async (
      reference_id: string,
      locale_code: string,
      translations: Record<string, string>
    ) => {
      const query = `reference_id=${reference_id}&locale_code=${locale_code}`
      const { data } = await api.get(`/admin/translations?${query}`, admin)
      await post("/admin/translations/batch", {
        update: [{ id: data.translations[0].id, translations }],
      })
    }

    const save = async (entry: Row, changes: object) => {
      const { revision, title, slug, sales_channel_ids } = entry.draft
      const { fields, translations, blocks } = entry.draft
      return await post(`${ENTRIES}/${entry.id}`, {
        revision,
        title,
        slug,
        sales_channel_ids,
        fields,
        translations,
        blocks,
        ...changes,
      })
    }
    const publish = async ({ id, draft }: Row) =>
      (await post(`${ENTRIES}/${id}/publish`, { revision: draft.revision }))
        .entry

    beforeEach(async () => {
      const container = getContainer()
      const login = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: login })
      await createUserAccountWorkflow(container).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: login.email, first_name: "Anna" },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", login)
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Webshop", type: "publishable", created_by: "" }],
        },
      })
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channels[0].id] },
      })
      storefront = { headers: { "x-publishable-api-key": keys[0].token } }
    })

    it("takes a page through the languages of a store", async () => {
      await setStoreLocales("en-US", "de-DE")
      const text = (value: string) => ({ value })

      // Translated into a language of the store, and into Latvian, which the
      // plugin's option added to Medusa's list but the store does not have yet.
      const { entry: created, warnings } = await post(ENTRIES, {
        type: "page",
        title: "About us",
        slug: "about-us",
        translations: {
          "de-DE": { slug: "ueber-uns", title: text("Über uns") },
          "lv-LV": { slug: "par-mums", title: text("Par mums") },
        },
        blocks: [
          {
            type: "hero",
            fields: { heading: "Hello" },
            translations: {
              "de-DE": { heading: text("Hallo") },
              "lv-LV": { heading: text("Sveiki") },
            },
          },
          { type: "hero", locales: ["de-DE"], fields: { heading: "Impressum" } },
        ],
      })
      expect(warnings).toMatchObject([
        { path: "translations.lv-LV", code: "unknown_locale" },
      ])
      expect(await visit(page("ueber-uns"), "de-DE")).toBe(404)

      let entry = await publish(created)
      const { id } = entry
      const [hero] = entry.draft.blocks
      expect(await visit(page("about-us"))).toMatchObject({
        id,
        locale: null,
        title: "About us",
        alternates: [
          { locale: "en-US", slug: "about-us" },
          { locale: "de-DE", slug: "ueber-uns" },
        ],
        blocks: [{ fields: { heading: "Hello" } }],
      })
      expect(await visit(page("ueber-uns"), "de-DE")).toMatchObject({
        id,
        locale: "de-DE",
        title: "Über uns",
        blocks: [
          { fields: { heading: "Hallo" } },
          { fields: { heading: "Impressum" } },
        ],
      })
      expect(await visit(page("about-us"), "de-DE")).toBe(404)
      expect(await visit(page("par-mums"), "lv-LV")).toBe(404)
      expect(await sitemap("de-DE")).toEqual(["ueber-uns"])

      // The store opens in Latvia: live at once, without a publish.
      await setStoreLocales("en-US", "de-DE", "lv-LV")
      expect(await visit(page("par-mums"), "lv-LV")).toMatchObject({
        title: "Par mums",
        blocks: [{ fields: { heading: "Sveiki" } }],
        alternates: [
          { locale: "en-US", slug: "about-us" },
          { locale: "de-DE", slug: "ueber-uns" },
          { locale: "lv-LV", slug: "par-mums" },
        ],
      })

      // Another page cannot take a translated address.
      const { entry: other } = await post(ENTRIES, {
        type: "page",
        title: "Team",
        slug: "team",
        translations: { "lv-LV": { slug: "par-mums" } },
      })
      const clash = await refused(
        api.post(`${ENTRIES}/${other.id}/publish`, { revision: 1 }, admin)
      )
      expect(clash.errors).toMatchObject([
        { path: "translations.lv-LV.slug", code: "slug_in_use" },
      ])

      // A text is changed in Medusa's screen, and is live. Publishing asks first.
      await editInMedusa(hero.id, "de-DE", { heading: "Moin" })
      expect((await visit(page("ueber-uns"), "de-DE")).blocks[0]).toMatchObject({
        fields: { heading: "Moin" },
      })
      const unsettled = await refused(
        api.post(
          `${ENTRIES}/${id}/publish`,
          { revision: entry.draft.revision },
          admin
        )
      )
      const path = `blocks.${hero.id}.translations.de-DE.heading`
      expect(unsettled.errors).toMatchObject([
        { path, code: "changed_in_medusa" },
      ])
      const settled = await save(entry, {
        blocks: entry.draft.blocks.map((block: Row) =>
          block.id === hero.id
            ? {
                ...block,
                translations: {
                  ...block.translations,
                  "de-DE": { heading: { value: "Servus", replaces: "Moin" } },
                },
              }
            : block
        ),
      })
      entry = await publish(settled.entry)
      expect(entry.medusa_edits).toEqual([])
      expect((await visit(page("ueber-uns"), "de-DE")).blocks[0]).toMatchObject({
        fields: { heading: "Servus" },
      })

      // The homepage, with German switched off: only `/home` still has it.
      await post(PLACEMENTS, {
        role: "homepage",
        sales_channel_id: null,
        entry_id: id,
      })
      expect(await visit("/home", "de-DE")).toMatchObject({
        locale: "de-DE",
        slug: "ueber-uns",
      })
      const { translations } = entry.draft
      const without = await save(entry, {
        translations: {
          ...translations,
          "de-DE": { ...translations["de-DE"], is_enabled: false },
        },
      })
      entry = await publish(without.entry)
      expect(await visit("/home", "de-DE")).toMatchObject({
        locale: null,
        title: "About us",
        alternates: [
          { locale: "en-US", slug: "about-us" },
          { locale: "lv-LV", slug: "par-mums" },
        ],
        blocks: [{ fields: { heading: "Hello" } }],
      })
      expect(await visit(page("ueber-uns"), "de-DE")).toBe(404)
      expect(await sitemap("de-DE")).toEqual([])
      expect(await sitemap("lv-LV")).toEqual(["par-mums"])

      // The version from before brings German back.
      const { entry: restored } = await post(
        `${ENTRIES}/${id}/versions/2/restore`,
        { revision: entry.draft.revision }
      )
      await publish(restored)
      expect(await visit("/home", "de-DE")).toMatchObject({
        locale: "de-DE",
        title: "Über uns",
      })

      // Latvian is removed from the store: its texts stay, but nobody gets them.
      await setStoreLocales("en-US", "de-DE")
      expect(await visit(page("par-mums"), "lv-LV")).toBe(404)
      expect(await visit(page("about-us"), "lv-LV")).toMatchObject({
        locale: null,
        title: "About us",
        alternates: [
          { locale: "en-US", slug: "about-us" },
          { locale: "de-DE", slug: "ueber-uns" },
        ],
      })

      // Added back, and the page is there again without a publish.
      await setStoreLocales("en-US", "de-DE", "lv-LV")
      expect(await visit(page("par-mums"), "lv-LV")).toMatchObject({
        locale: "lv-LV",
        title: "Par mums",
        blocks: [{ fields: { heading: "Sveiki" } }],
        alternates: [
          { locale: "en-US", slug: "about-us" },
          { locale: "de-DE", slug: "ueber-uns" },
          { locale: "lv-LV", slug: "par-mums" },
        ],
      })
    })
  },
})
