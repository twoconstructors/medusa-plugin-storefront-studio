import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import countTranslations from "medusa-plugin-storefront-studio/migration-scripts/storefront-studio-translation-counts"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import { storefrontStudioSaveDraftWorkflow } from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"
const LANGUAGES = "/admin/content/languages"

const failStep = createStep(
  "test-fail-after-save",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingSaveWorkflow = createWorkflow(
  "failing-translation-save",
  function (input: {
    id: string
    revision: number
    content: unknown
    user_id: string | null
  }) {
    const saved = storefrontStudioSaveDraftWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(saved)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    let admin: { headers: Record<string, string> }

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, params: Record<string, unknown> = {}) =>
      await api
        .get(path, { ...admin, params })
        .catch(({ response }) => response)
    const post = async (path: string, body: object = {}) => {
      const { status, data } = await api
        .post(`${URL}${path}`, body, admin)
        .catch(({ response }) => response)
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry
    }
    const create = async (body: object) =>
      await post("", { type: "page", ...body })

    /**
     * The status of a page in the list, as `[locale, total, missing, outdated]`,
     * with "off" at the end where the page is off.
     */
    const statusOf = async (id: string) => {
      const { status, data } = await get(URL, { id })
      expect(status).toBe(200)
      return data.entries[0].translation_status.map(
        ({ locale, total, missing, outdated, is_enabled, ...rest }) => {
          expect(rest).toEqual({})
          return [
            locale,
            total,
            missing,
            outdated,
            ...(is_enabled ? [] : ["off"]),
          ]
        }
      )
    }

    /** The titles that the filter finds, with the number on all pages. */
    const found = async (translations: unknown, params: object = {}) => {
      const { status, data } = await get(URL, {
        translations,
        order: "title",
        ...params,
      })
      expect({ status, message: data.message }).toEqual({ status: 200 })
      return [data.count, data.entries.map(({ draft }) => draft.title)]
    }

    /** The stored rows of an entry, or of all. */
    const rowsOf = async (id?: string) => {
      const { rows } = await dbConnection.raw(
        `select entry_id, locale, total, missing, outdated, is_enabled
         from storefront_studio_entry_translation
         ${id ? "where entry_id = ?" : ""}
         order by entry_id, locale nulls last`,
        id ? [id] : []
      )
      return rows
    }

    const setStoreLocales = async (...codes: string[]) => {
      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    }

    const german = (value: string) => ({ "de-DE": { title: { value } } })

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
      // The language of the original is `en-US`.
      await setStoreLocales("fr-FR", "de-DE", "en-US")
    })

    describe("the status in the list", () => {
      it("counts the texts of a new page in each language of the store", async () => {
        const { id } = await create({
          title: "About us",
          slug: "about-us",
          fields: { seo_title: "About", seo_image: "image_1" },
          translations: { "de-DE": { slug: "ueber-uns" } },
          blocks: [
            {
              type: "hero",
              fields: {
                heading: "Hello",
                button_label: "Contact",
                button_link: "/contact",
              },
              translations: { "de-DE": { heading: { value: "Hallo" } } },
            },
          ],
        })

        expect(await statusOf(id)).toEqual([
          ["de-DE", 4, 3, 0],
          ["fr-FR", 4, 4, 0],
        ])
        // Only a list has it.
        expect((await get(`${URL}/${id}`)).data.entry).not.toHaveProperty(
          "translation_status"
        )
      })

      it("follows every save", async () => {
        const { id, draft } = await create({
          title: "About us",
          translations: german("Über uns"),
        })
        expect(await statusOf(id)).toEqual([
          ["de-DE", 1, 0, 0],
          ["fr-FR", 1, 1, 0],
        ])

        // The original changes, and one that was empty is filled in.
        await post(`/${id}`, {
          revision: 1,
          title: "About our shop",
          fields: { seo_title: "Shop" },
          translations: draft.translations,
        })
        expect(await statusOf(id)).toEqual([
          ["de-DE", 2, 1, 1],
          ["fr-FR", 2, 2, 0],
        ])

        // A text whose original is empty again does not count.
        await post(`/${id}`, {
          revision: 2,
          title: "About us",
          translations: {
            "de-DE": {
              ...draft.translations["de-DE"],
              fields: { seo_title: { value: "Laden", original: "Shop" } },
            },
          },
        })
        expect(await statusOf(id)).toEqual([
          ["de-DE", 1, 0, 0],
          ["fr-FR", 1, 1, 0],
        ])

        // Without its translations, the page has no row for German any more.
        await post(`/${id}`, { revision: 3, title: "About us" })
        expect(await statusOf(id)).toEqual([
          ["de-DE", 1, 1, 0],
          ["fr-FR", 1, 1, 0],
        ])
        expect(await rowsOf(id)).toHaveLength(1)
      })

      it("leaves out a block in the languages where it is hidden", async () => {
        const { id } = await create({
          title: "About us",
          blocks: [
            {
              type: "hero",
              locales: ["original", "de-DE"],
              fields: { heading: "Hello" },
            },
            {
              type: "hero",
              locales: ["original"],
              fields: { heading: "Only here" },
            },
          ],
        })

        expect(await statusOf(id)).toEqual([
          ["de-DE", 2, 2, 0],
          ["fr-FR", 1, 1, 0],
        ])
      })

      it("says when the page is off in a language", async () => {
        const { id } = await create({
          title: "About us",
          translations: { "de-DE": { is_enabled: false } },
        })

        expect(await statusOf(id)).toEqual([
          ["de-DE", 1, 1, 0, "off"],
          ["fr-FR", 1, 1, 0],
        ])
      })

      it("has the languages that the store has at that moment", async () => {
        const { id } = await create({
          title: "About us",
          translations: {
            ...german("Über uns"),
            "en-US": { title: { value: "Not a translation" } },
          },
        })

        await setStoreLocales("fr-FR", "et-EE", "en-US")
        expect(await statusOf(id)).toEqual([
          ["et-EE", 1, 1, 0],
          ["fr-FR", 1, 1, 0],
        ])

        await setStoreLocales("de-DE", "en-US")
        expect(await statusOf(id)).toEqual([["de-DE", 1, 0, 0]])

        for (const codes of [["en-US"], []]) {
          await setStoreLocales(...codes)
          expect(await statusOf(id)).toEqual([])
        }
      })

      it("goes with the content of a copy and of a restored version", async () => {
        const { id } = await create({
          title: "About us",
          slug: "about-us",
          translations: german("Über uns"),
        })
        await post(`/${id}/publish`, { revision: 1 })
        await post(`/${id}`, {
          revision: 1,
          title: "About us",
          slug: "about-us",
        })
        const changed = [
          ["de-DE", 1, 1, 0],
          ["fr-FR", 1, 1, 0],
        ]
        const translated = [
          ["de-DE", 1, 0, 0],
          ["fr-FR", 1, 1, 0],
        ]
        expect(await statusOf(id)).toEqual(changed)

        await post(`/${id}/versions/1/restore`, { revision: 2 })
        expect(await statusOf(id)).toEqual(translated)

        // The copy's title is another one, and its translation still fits.
        const copy = await post(`/${id}/duplicate`)
        expect(await statusOf(copy.id)).toEqual(translated)
      })

      it("is as before when a save is undone", async () => {
        const { id } = await create({
          title: "About us",
          translations: german("Über uns"),
        })
        const before = await rowsOf(id)

        const { errors } = await failingSaveWorkflow(getContainer()).run({
          input: {
            id,
            revision: 1,
            content: {
              title: "About our shop",
              fields: { seo_title: "Shop" },
              translations: { "fr-FR": { is_enabled: false } },
            },
            user_id: null,
          },
          throwOnError: false,
        })

        expect(errors).toMatchObject([{ error: { message: "A later step" } }])
        expect((await get(`${URL}/${id}`)).data.entry.draft.revision).toBe(3)
        expect(await rowsOf(id)).toEqual(before)
      })

      it("stays when a save is refused", async () => {
        const { id } = await create({ title: "About us" })
        const before = await rowsOf(id)

        const { response } = await api
          .post(`${URL}/${id}`, { revision: 7, title: "", slug: "" }, admin)
          .catch((error) => error)

        expect(response.status).toBe(409)
        expect(await rowsOf(id)).toEqual(before)
      })

      it("is gone with the page", async () => {
        const { id } = await create({
          title: "About us",
          translations: german("Über uns"),
        })
        const other = await create({ title: "Contact" })
        expect(await rowsOf(id)).toHaveLength(2)

        await api.delete(`${URL}/${id}`, admin)

        expect(await rowsOf()).toMatchObject([{ entry_id: other.id }])
      })

      it("is gone with a page that is deleted during a save", async () => {
        const { id } = await create({ title: "About us" })
        const waitFor = async (count: number) => {
          let waiting = 0
          for (let tries = 0; waiting < count && tries < 100; tries++) {
            await new Promise((resolve) => setTimeout(resolve, 50))
            const { rows } = await dbConnection.raw(
              `select count(*)::int as count from pg_stat_activity
               where datname = current_database() and wait_event_type = 'Lock'`
            )
            waiting = rows[0].count
          }
          expect(waiting).toBe(count)
        }
        // The save has to wait for this row, which its own would repeat. It has
        // locked the draft by then.
        const holder = await dbConnection.transaction()
        await holder.raw(
          `insert into storefront_studio_entry_translation
             (id, entry_id, locale, total, missing, outdated, is_enabled)
           values ('sftrans_held', ?, 'de-DE', 1, 1, 0, true)`,
          [id]
        )
        let save: Promise<unknown> | undefined
        let removal: Promise<{ status: number }> | undefined
        try {
          save = post(`/${id}`, {
            revision: 1,
            title: "About us",
            translations: german("Über uns"),
          })
          await waitFor(1)
          removal = api.delete(`${URL}/${id}`, admin)
          await waitFor(2)
        } finally {
          await holder.rollback()
          await Promise.allSettled([save, removal])
        }

        await save
        expect((await removal)?.status).toBe(200)
        expect(await rowsOf()).toEqual([])
      })
    })

    describe("the filter", () => {
      const both = (german: string, french: string) => ({
        "de-DE": { title: { value: german } },
        "fr-FR": { title: { value: french } },
      })

      beforeEach(async () => {
        await create({ title: "Ready", translations: both("Fertig", "Prêt") })
        await create({ title: "One of two", translations: german("Eins") })
        await create({
          title: "Outdated",
          translations: {
            "de-DE": { title: { value: "Alt", original: "Old" } },
            "fr-FR": { title: { value: "Vieux", original: "Old" } },
          },
        })
        await create({ title: "Untouched" })
        await create({
          title: "Off in French",
          translations: { ...german("Aus"), "fr-FR": { is_enabled: false } },
        })
        await create({
          title: "Off everywhere",
          translations: {
            "de-DE": { is_enabled: false },
            "fr-FR": { is_enabled: false },
          },
        })
        await create({
          title: "On and not started",
          translations: {
            "de-DE": { title: { value: "Aus" }, is_enabled: false },
          },
        })
      })

      it("finds pages by how far their translations are", async () => {
        const ready = ["Off everywhere", "Off in French", "Ready"]
        const incomplete = ["One of two", "Outdated"]
        const notStarted = ["On and not started", "Untouched"]

        expect(await found("ready")).toEqual([3, ready])
        expect(await found("incomplete")).toEqual([2, incomplete])
        expect(await found("not_started")).toEqual([2, notStarted])
        expect(await found(["incomplete", "not_started"])).toEqual([
          4,
          [...incomplete, ...notStarted].sort(),
        ])
        expect(await found(["ready", "incomplete", "not_started"])).toEqual([
          7,
          [...ready, ...incomplete, ...notStarted].sort(),
        ])
      })

      it("goes with other filters and with pages", async () => {
        expect(await found("ready", { q: "off" })).toEqual([
          2,
          ["Off everywhere", "Off in French"],
        ])
        expect(await found("ready", { status: "published" })).toEqual([0, []])
        expect(await found("ready", { type: "page", limit: 2 })).toEqual([
          3,
          ["Off everywhere", "Off in French"],
        ])
        expect(await found("ready", { limit: 2, offset: 2 })).toEqual([
          3,
          ["Ready"],
        ])
      })

      it("looks at the languages that the store has at that moment", async () => {
        await setStoreLocales("de-DE", "en-US")
        expect(await found("ready")).toEqual([
          5,
          [
            "Off everywhere",
            "Off in French",
            "On and not started",
            "One of two",
            "Ready",
          ],
        ])

        // One that no page names.
        await setStoreLocales("de-DE", "fr-FR", "et-EE", "en-US")
        expect(await found("ready")).toEqual([0, []])
        expect(await found("not_started")).toEqual([
          3,
          ["Off everywhere", "On and not started", "Untouched"],
        ])

        // Without languages, there is nothing to translate.
        await setStoreLocales()
        expect((await found("ready"))[0]).toBe(7)
        expect(await found(["incomplete", "not_started"])).toEqual([0, []])
      })

      it("refuses a value that does not exist", async () => {
        for (const translations of ["done", ["ready", "done"], ""]) {
          const { status, data } = await get(URL, { translations })
          expect({ translations, status, type: data.type }).toEqual({
            translations,
            status: 400,
            type: "invalid_data",
          })
          expect(data.message).toContain("ready, incomplete, not_started")
        }
      })
    })

    describe("the script for older drafts", () => {
      it("counts what has no counts yet, also when it runs twice", async () => {
        await create({ title: "About us", translations: german("Über uns") })
        const { id } = await create({
          title: "Contact",
          blocks: [{ type: "hero", fields: { heading: "Hello" } }],
        })
        const kept = await create({ title: "Kept" })
        const expected = await rowsOf()
        await dbConnection.raw(
          "delete from storefront_studio_entry_translation where entry_id <> ?",
          [kept.id]
        )
        // As it was stored before there were translations.
        await dbConnection.raw(
          `update storefront_studio_entry_version
           set content = jsonb_set(
             content - 'translations', '{blocks,0}',
             content->'blocks'->0 #- '{translations}'
           ) where entry_id = ?`,
          [id]
        )
        const { rows: before } = await dbConnection.raw(
          "select id from storefront_studio_entry_translation"
        )
        // Until then nobody knows how far they are, so no value finds them.
        expect(await statusOf(id)).toEqual([])
        expect(await found(["ready", "incomplete", "not_started"])).toEqual([
          1,
          ["Kept"],
        ])

        await countTranslations({ container: getContainer() })
        expect(await rowsOf()).toEqual(expected)
        await countTranslations({ container: getContainer() })
        expect(await rowsOf()).toEqual(expected)

        // It leaves the counts alone that were there.
        const { rows: after } = await dbConnection.raw(
          "select id from storefront_studio_entry_translation where entry_id = ?",
          [kept.id]
        )
        expect(after).toEqual(before)
      })

      it("gives a draft with very many languages at most 201 rows", async () => {
        const { id } = await create({ title: "About us" })
        await dbConnection.raw(
          `update storefront_studio_entry_version
           set content = jsonb_set(content, '{blocks}', (
             select jsonb_agg(jsonb_build_object(
               'id', 'block_' || n, 'type', 'hero', 'fields', '{}'::jsonb,
               'locales', jsonb_build_array('aa-X' || n)
             )) from generate_series(1, 1000) n
           )) where entry_id = ?`,
          [id]
        )
        await dbConnection.raw(
          "delete from storefront_studio_entry_translation"
        )

        await countTranslations({ container: getContainer() })

        expect(await rowsOf(id)).toHaveLength(201)
        expect(await service().addTranslationCounts()).toBe(0)
      })

      it("goes on until every draft is counted", async () => {
        await dbConnection.raw(
          `insert into storefront_studio_entry (id, type)
           select 'entry_' || n, 'page' from generate_series(1, 230) n`
        )
        await dbConnection.raw(
          `insert into storefront_studio_entry_version
             (id, entry_id, status, revision, title, slug, entry_ids, block_ids, content)
           select 'version_' || n, 'entry_' || n, 'draft', 1, 'Page', '', '{}', '{}',
             '{"title":"Page","slug":"","fields":{},"blocks":[]}'
           from generate_series(1, 230) n`
        )

        await countTranslations({ container: getContainer() })

        const rows = await rowsOf()
        expect(rows).toHaveLength(230)
        expect(rows[0]).toMatchObject({ locale: null, total: 1, missing: 1 })
        expect(await service().addTranslationCounts()).toBe(0)
      })
    })

    describe("the languages", () => {
      it("are the store's with their names, and the original's apart", async () => {
        // The plugin adds `lv-LV` to Medusa's list.
        await setStoreLocales("lv-LV", "en-US", "de-DE")

        const { status, data } = await get(LANGUAGES)

        expect(status).toBe(200)
        expect(data).toEqual({
          languages: [
            { code: "de-DE", name: expect.stringContaining("German") },
            { code: "lv-LV", name: "Latvian (Latvia)" },
          ],
          original: { code: "en-US", name: expect.stringContaining("English") },
        })
      })

      it("are none in a store without languages", async () => {
        await setStoreLocales()

        expect((await get(LANGUAGES)).data).toMatchObject({
          languages: [],
          original: { code: "en-US" },
        })
      })

      it("have their code as the name when Medusa has none", async () => {
        await setStoreLocales("qq-QQ")

        expect((await get(LANGUAGES)).data.languages).toEqual([
          { code: "qq-QQ", name: "qq-QQ" },
        ])
      })

      it("have no original when the store did not name it", async () => {
        const defaultLocale = jest
          .spyOn(service(), "getDefaultLocale")
          .mockResolvedValue(null)
        try {
          const { data } = await get(LANGUAGES)

          expect(data.original).toBeNull()
          expect(data.languages.map(({ code }) => code)).toEqual([
            "de-DE",
            "en-US",
            "fr-FR",
          ])
        } finally {
          defaultLocale.mockRestore()
        }
      })
    })

    it("refuses anyone without an admin login", async () => {
      admin = { headers: {} }

      expect((await get(LANGUAGES)).status).toBe(401)
      expect((await get(URL, { translations: "ready" })).status).toBe(401)
    })
  },
})
