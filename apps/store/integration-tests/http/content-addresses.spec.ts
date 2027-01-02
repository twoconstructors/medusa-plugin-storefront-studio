import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  EntryEvents,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-addresses",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-addresses",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

const failingUnpublishWorkflow = createWorkflow(
  "failing-unpublish-addresses",
  function (input: { id: string }) {
    const unpublished = storefrontStudioUnpublishEntryWorkflow.runAsStep({
      input,
    })
    failStep()
    return new WorkflowResponse(unpublished)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    let events: { name: string; data: Row }[]

    /** The answer to a request, also when it is an error. */
    const get = async (path: string) =>
      await api.get(`${URL}${path}`, admin).catch(({ response }) => response)
    const post = async (path: string, body: object = {}) =>
      await api
        .post(`${URL}${path}`, body, admin)
        .catch(({ response }) => response)

    /** Addresses by language, as a draft's translations. */
    const inLanguages = (slugs: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(slugs).map(([locale, slug]) => [locale, { slug }])
      )
    /** The content of a page with an address in each of these languages. */
    const page = (
      slug: string,
      slugs: Record<string, string> = {},
      body: object = {}
    ) => ({ title: slug, slug, translations: inLanguages(slugs), ...body })

    const create = async (content: object) => {
      const { status, data } = await post("", { type: "page", ...content })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data as { entry: Row; warnings: Row[] }
    }
    const save = async (id: string, revision: number, content: object) => {
      const { status, data } = await post(`/${id}`, { revision, ...content })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
    }
    const publish = async (id: string, revision = 1) => {
      const { status, data } = await post(`/${id}/publish`, { revision })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
    }
    const createLive = async (content: object): Promise<string> => {
      const { entry } = await create(content)
      await publish(entry.id)
      return entry.id
    }
    const codes = (errors: Row[]) =>
      errors.map(({ path, code }) => `${path} ${code}`)
    /** What a new page is warned about, and then refused for. */
    const refusal = async (content: object) => {
      const { entry, warnings } = await create(content)
      const { status, data } = await post(`/${entry.id}/publish`, {
        revision: 1,
      })
      expect(status).toBe(400)
      expect(data.code).toBe("invalid_content")
      expect(data.errors).toEqual(warnings)
      expect((await localesOf(entry.id)).length).toBe(0)
      return codes(data.errors)
    }

    const rows = async (table: string): Promise<Row[]> => {
      const { rows } = await dbConnection.raw("select * from ?? order by id", [
        `storefront_studio_${table}`,
      ])
      return rows
    }
    const localesOf = async (id: string) =>
      (await rows("entry_locale"))
        .filter(({ entry_id }) => entry_id === id)
        .sort((a, b) => a.locale.localeCompare(b.locale))
    /** Every row that a publish writes, without when it was last written. */
    const everything = async () =>
      await Promise.all(
        ["entry", "entry_locale", "entry_version", "old_address", "page"].map(async (table) =>
          (await rows(table)).map(({ updated_at: _updated, ...row }) => row)
        )
      )

    const until = async (isDone: () => boolean | Promise<boolean>) => {
      for (let tries = 0; tries < 100 && !(await isDone()); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }

    /** The data of the plugin's events up to that of a page published now. */
    const eventsSoFar = async () => {
      const id = await createLive(page("marker"))
      await until(() => events.some(({ data }) => data.id === id))
      return events.filter(({ data }) => data.id !== id)
    }

    /**
     * Holds the lock on an address until all requests wait for it, so that each
     * has made its first check before any can write.
     */
    const atOnce = async <T>(slug: string, requests: (() => Promise<T>)[]) => {
      const holder = await dbConnection.transaction()
      await holder.raw("select pg_advisory_xact_lock(hashtextextended(?, 0))", [
        `storefront_studio_slug:page:${slug}`,
      ])
      const started = requests.map((request) => request())
      let waiting = 0
      await until(async () => {
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        waiting = rows[0].count
        return waiting === requests.length
      })
      await holder.commit()
      const answers = await Promise.all(started)
      expect(waiting).toBe(requests.length)
      return answers
    }

    const record = async ({ name, data }: { name: string; data: Row }) => {
      events.push({ name, data })
    }

    beforeEach(async () => {
      events = []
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

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: ["de-DE", "fr-FR"].map((locale_code) => ({
          locale_code,
        })),
      })
      for (const name of Object.values(EntryEvents)) {
        container
          .resolve(Modules.EVENT_BUS)
          .subscribe(name, record as never, { subscriberId: `test-${name}` })
      }
    })

    afterEach(() => {
      for (const name of Object.values(EntryEvents)) {
        getContainer()
          .resolve(Modules.EVENT_BUS)
          .unsubscribe(name, record as never, { subscriberId: `test-${name}` })
      }
    })

    describe("a live page", () => {
      it("has a row for each language, which stays while the language does", async () => {
        const id = await createLive({
          title: "About",
          slug: "about",
          translations: {
            "de-DE": { slug: "ueber-uns" },
            "fr-FR": { is_enabled: false },
          },
        })
        const [german, french] = await localesOf(id)
        expect(german).toMatchObject({
          id: expect.stringMatching(/^sfloc_/),
          locale: "de-DE",
          slug: "ueber-uns",
          is_enabled: true,
        })
        expect(french).toMatchObject({
          locale: "fr-FR",
          slug: null,
          is_enabled: false,
        })

        await save(id, 1, page("about", { "de-DE": "wir", "it-IT": "noi" }))
        // Nothing changes until the publish.
        expect(await localesOf(id)).toEqual([german, french])
        await publish(id, 2)

        const { id: rowId, created_at } = german
        expect(await localesOf(id)).toMatchObject([
          { id: rowId, created_at, locale: "de-DE", slug: "wir" },
          { locale: "it-IT", slug: "noi", is_enabled: true },
        ])

        await post(`/${id}/unpublish`)
        expect(await rows("entry_locale")).toEqual([])
      })
    })

    describe("an address in a language", () => {
      it("is refused when another page has it there", async () => {
        await createLive(page("about", { "de-DE": "ueber-uns" }))

        expect(await refusal(page("team", { "de-DE": "ueber-uns" }))).toEqual([
          "translations.de-DE.slug slug_in_use",
        ])
        // It is free in another language, and as an original.
        await createLive(page("team", { "fr-FR": "ueber-uns" }))
        await createLive(page("ueber-uns", { "de-DE": "a", "fr-FR": "b" }))
      })

      it("is refused when it is the original of a page without one there", async () => {
        const other = await createLive(page("about", { "fr-FR": "a-propos" }))
        const team = page("team", { "de-DE": "about" })
        expect(await refusal(team)).toEqual([
          "translations.de-DE.slug slug_in_use",
        ])

        // With a German address of its own, the other page leaves it free.
        await save(other, 1, page("about", { "de-DE": "ueber-uns" }))
        await publish(other, 2)
        const id = await createLive(team)

        // And cannot have it back.
        await save(other, 2, page("about"))
        const { status, data } = await post(`/${other}/publish`, {
          revision: 3,
        })
        expect(status).toBe(400)
        expect(data.errors).toEqual([
          {
            path: "translations.de-DE.slug",
            code: "slug_in_use",
            message: expect.stringContaining("an address of its own"),
            used_by: { id: expect.any(String), title: "team", sales_channel_ids: null },
          },
        ])
        await post(`/${id}/unpublish`)
        await publish(other, 3)
      })

      it("is refused for an original that another page has as its own", async () => {
        await createLive(page("team", { "de-DE": "about", "fr-FR": "about" }))

        expect(await refusal(page("about"))).toEqual([
          "translations.de-DE.slug slug_in_use",
          "translations.fr-FR.slug slug_in_use",
        ])
        expect(await refusal(page("about", { "de-DE": "ueber-uns" }))).toEqual([
          "translations.fr-FR.slug slug_in_use",
        ])
        await createLive(page("about", { "de-DE": "x", "fr-FR": "y" }))
      })

      it("is reported with the original's, all at once", async () => {
        await createLive(page("about", { "de-DE": "ueber-uns" }))

        expect(await refusal(page("about", { "de-DE": "ueber-uns" }))).toEqual([
          "slug slug_in_use",
          "translations.de-DE.slug slug_in_use",
        ])
        // Also for a draft that has no original yet.
        const { warnings } = await create(page("", { "de-DE": "ueber-uns" }))
        expect(codes(warnings)).toEqual(["translations.de-DE.slug slug_in_use"])
      })

      it("can be live in two channels that are apart", async () => {
        const { result } = await createSalesChannelsWorkflow(
          getContainer()
        ).run({
          input: { salesChannelsData: [{ name: "Web" }, { name: "Outlet" }] },
        })
        const [web, outlet] = result.map(({ id }) => id)
        const inChannel = (slug: string, german: string, channel: string) =>
          page(slug, { "de-DE": german }, { sales_channel_ids: [channel] })
        await createLive(inChannel("about", "ueber-uns", web))

        await createLive(inChannel("team", "ueber-uns", outlet))
        await createLive(inChannel("shop", "about", outlet))

        expect(await refusal(inChannel("jobs", "ueber-uns", web))).toEqual([
          "translations.de-DE.slug slug_in_use",
        ])
        expect(await refusal(page("jobs", { "de-DE": "ueber-uns" }))).toEqual([
          "translations.de-DE.slug slug_in_use",
        ])
      })

      it("stays reserved while the language is off or not in the store", async () => {
        await createLive({
          title: "About",
          slug: "about",
          translations: {
            "de-DE": { is_enabled: false, slug: "ueber-uns" },
            "fr-FR": { is_enabled: false },
          },
        })
        await createLive(page("team", { "es-ES": "equipo" }))

        expect(await refusal(page("a", { "de-DE": "ueber-uns" }))).toEqual([
          "translations.de-DE.slug slug_in_use",
        ])
        expect(await refusal(page("a", { "fr-FR": "about" }))).toEqual([
          "translations.fr-FR.slug slug_in_use",
        ])
        const { entry } = await create(page("a", { "es-ES": "equipo" }))
        const { data } = await post(`/${entry.id}/publish`, { revision: 1 })
        expect(codes(data.errors)).toEqual([
          "translations.es-ES.slug slug_in_use",
        ])
      })

      it("goes to one of two pages that publish at once", async () => {
        for (const [slug, first, second] of [
          // One address of their own.
          [
            "ueber-uns",
            page("one", { "de-DE": "ueber-uns" }),
            page("two", { "de-DE": "ueber-uns" }),
          ],
          // One page's original, which the other has as its own.
          ["about", page("about"), page("three", { "de-DE": "about" })],
        ] as const) {
          const ids = [
            (await create(first)).entry.id,
            (await create(second)).entry.id,
          ]
          const answers = await atOnce(
            slug,
            ids.map((id) => () => post(`/${id}/publish`, { revision: 1 }))
          )

          expect(answers.map(({ status }) => status).sort()).toEqual([200, 400])
          const refused = answers.find(({ status }) => status === 400)!
          expect(codes(refused.data.errors)).toEqual([
            "translations.de-DE.slug slug_in_use",
          ])
        }
      })

      it("is freed only under its lock", async () => {
        const [first, second, third] = [
          await createLive(page("one", { "de-DE": "eins" })),
          await createLive(page("two", { "fr-FR": "eins" })),
          await createLive(page("three", { "it-IT": "eins" })),
        ]
        await save(third, 1, page("three"))

        const answers = await atOnce<any>("eins", [
          () => post(`/${first}/unpublish`),
          () => api.delete(`${URL}/${second}`, admin),
          () => post(`/${third}/publish`, { revision: 2 }),
        ])

        expect(answers.map(({ status }) => status)).toEqual([200, 200, 200])
        expect(await rows("entry_locale")).toEqual([])
      })
    })

    describe("a later step that fails", () => {
      const failToPublish = async (id: string, revision: number) => {
        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision, user_id: null },
          })
        ).rejects.toMatchObject({ message: "A later step" })
      }
      /** A live page whose draft changes its addresses. */
      const createMoving = async () => {
        const id = await createLive(
          page("about", { "de-DE": "ueber-uns", "fr-FR": "a-propos" })
        )
        await save(id, 1, page("about", { "de-DE": "wir", "it-IT": "noi" }))
        return id
      }

      it("puts the old addresses back", async () => {
        const id = await createMoving()
        const before = await everything()
        let between: Row[] = []
        meanwhile = async () => {
          between = await localesOf(id)
        }

        await failToPublish(id, 2)

        // The publish had been committed.
        expect(between.map(({ slug }) => slug)).toEqual(["wir", "noi"])
        expect(await everything()).toEqual(before)

        await expect(
          failingUnpublishWorkflow(getContainer()).run({ input: { id } })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(between).toEqual([])
        expect(await everything()).toEqual(before)
      })

      it("leaves the page offline when another took a translated address", async () => {
        const id = await createMoving()
        const { entry: other } = await create(
          page("other", { "de-DE": "ueber-uns" })
        )
        meanwhile = async () => await publish(other.id)

        await failToPublish(id, 2)

        const live = (await rows("entry")).filter(({ slug }) => slug !== null)
        expect(live).toMatchObject([{ id: other.id, slug: "other" }])
        expect(await localesOf(id)).toEqual([])
        expect(await localesOf(other.id)).toHaveLength(1)
        // Offline, but whole.
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "draft",
          draft: { translations: { "de-DE": { slug: "wir" } } },
        })
        expect((await get(`/${id}/versions`)).data.count).toBe(1)
      })

      it("puts the page back when the other took it in another language", async () => {
        const id = await createMoving()
        const before = await localesOf(id)
        const { entry: other } = await create(
          page("other", { "fr-FR": "ueber-uns" })
        )
        meanwhile = async () => await publish(other.id)

        await failToPublish(id, 2)

        expect((await get(`/${id}`)).data.entry.status).toBe("changed")
        expect(await localesOf(id)).toMatchObject(
          before.map(({ id, locale, slug }) => ({ id, locale, slug }))
        )
      })
    })

    describe("the events", () => {
      it("have the addresses in other languages, old and new", async () => {
        const id = await createLive({
          title: "About",
          slug: "about",
          translations: {
            "de-DE": { slug: "ueber-uns" },
            "fr-FR": { slug: "a-propos" },
            "it-IT": { slug: "chi-siamo" },
            // At the original's address, so it is not listed.
            "nl-NL": { title: { value: "Over ons" } },
          },
        })
        await save(
          id,
          1,
          page("about-us", {
            "de-DE": "wir",
            "it-IT": "chi-siamo",
            "es-ES": "nosotros",
            "pl-PL": "about",
          })
        )
        await publish(id, 2)
        await post(`/${id}/unpublish`)
        await publish(id, 2)
        await api.delete(`${URL}/${id}`, admin)

        const addresses = [
          { locale: "de-DE", slug: "wir" },
          { locale: "es-ES", slug: "nosotros" },
          { locale: "it-IT", slug: "chi-siamo" },
          { locale: "pl-PL", slug: "about" },
        ]
        const data = {
          id,
          type: "page",
          product_id: null,
          collection_id: null,
          category_id: null,
          slug: "about-us",
          locales: addresses,
        }
        expect(await eventsSoFar()).toEqual([
          {
            name: EntryEvents.PUBLISHED,
            data: {
              id,
              type: "page",
              product_id: null,
              collection_id: null,
              category_id: null,
              slug: "about",
              locales: [
                { locale: "de-DE", slug: "ueber-uns" },
                { locale: "fr-FR", slug: "a-propos" },
                { locale: "it-IT", slug: "chi-siamo" },
              ],
            },
          },
          {
            name: EntryEvents.PUBLISHED,
            data: {
              id,
              type: "page",
              product_id: null,
              collection_id: null,
              category_id: null,
              slug: "about-us",
              previous_slug: "about",
              locales: [
                { locale: "de-DE", slug: "wir", previous_slug: "ueber-uns" },
                // It had the original's address before.
                { locale: "es-ES", slug: "nosotros", previous_slug: "about" },
                // It has the original's now.
                { locale: "fr-FR", slug: "about-us", previous_slug: "a-propos" },
                { locale: "it-IT", slug: "chi-siamo" },
                // The original's address before, and its own now.
                { locale: "pl-PL", slug: "about" },
              ],
            },
          },
          { name: EntryEvents.UNPUBLISHED, data },
          // It was not live, so no address stopped working.
          { name: EntryEvents.PUBLISHED, data },
          { name: EntryEvents.DELETED, data },
        ])
      })
    })
  },
})
