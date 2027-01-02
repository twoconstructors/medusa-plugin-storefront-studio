import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioDeleteEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"
import { rowsOf } from "../rows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

/** What happens between a change and the later step that fails. */
let meanwhile: (id: string) => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-translations",
  async (id: string): Promise<StepResponse<null>> => {
    await meanwhile(id)
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-translations",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep(input.id)
    return new WorkflowResponse(published)
  }
)

const failingUnpublishWorkflow = createWorkflow(
  "failing-unpublish-translations",
  function (input: { id: string }) {
    const unpublished = storefrontStudioUnpublishEntryWorkflow.runAsStep({
      input,
    })
    failStep(input.id)
    return new WorkflowResponse(unpublished)
  }
)

const failingDeleteWorkflow = createWorkflow(
  "failing-delete-translations",
  function (input: { id: string }) {
    const deleted = storefrontStudioDeleteEntryWorkflow.runAsStep({ input })
    failStep(input.id)
    return new WorkflowResponse(deleted)
  }
)

const failingCreateWorkflow = createWorkflow(
  "failing-create-translations",
  function (input: { type: string; content: object; user_id: string | null }) {
    const created = storefrontStudioCreateEntryWorkflow.runAsStep({ input })
    failStep(created.entry.id)
    return new WorkflowResponse(created)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string) =>
      await api.get(`${URL}${path}`, admin).catch(({ response }) => response)
    const post = async (path: string, body: object = {}) =>
      await api
        .post(`${URL}${path}`, body, admin)
        .catch(({ response }) => response)
    const remove = async (path: string) =>
      await api.delete(`${URL}${path}`, admin).catch(({ response }) => response)

    const create = async (content: object) => {
      const { status, data } = await post("", { type: "page", ...content })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry as Row
    }
    const save = async (id: string, revision: number, content: object) => {
      const { status, data } = await post(`/${id}`, { revision, ...content })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry as Row
    }
    const publish = async (id: string, revision = 1) => {
      const { status, data } = await post(`/${id}/publish`, { revision })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry as Row
    }
    const createLive = async (content: object) =>
      await publish((await create(content)).id)

    const text = (value: string) => ({ value })
    const hero = (heading: string, german?: string, id?: string) => ({
      ...(id && { id }),
      type: "hero",
      fields: { heading },
      ...(german && { translations: { "de-DE": { heading: text(german) } } }),
    })
    /** A page with a German title, SEO title and Hero. */
    const page = (german: string, blocks: object[] = [hero("Hello", german)]) => ({
      title: "About",
      slug: "about",
      fields: { seo_title: "About" },
      translations: {
        "de-DE": {
          title: text(`${german} title`),
          fields: { seo_title: text(`${german} seo`) },
        },
      },
      blocks,
    })

    /** Every translation in Medusa of the plugin's rows, as it is stored. */
    const stored = async (): Promise<Row[]> => {
      const { rows } = await dbConnection.raw(
        `select id, reference, reference_id, locale_code, translations,
           translated_field_count, updated_at
         from translation
         where reference like 'storefront_studio_%'
         order by reference, reference_id, locale_code`
      )
      return rows
    }
    /**
     * What Medusa has, without what makes no difference to it: empty texts, and
     * which row holds a text.
     */
    const texts = async () =>
      (await stored()).flatMap(({ reference, reference_id, locale_code, ...row }) =>
        Object.entries<string>(row.translations)
          .filter(([, value]) => value !== "")
          .sort(([a], [b]) => a.localeCompare(b))
          .map(
            ([field, value]) =>
              `${reference.replace("storefront_studio_", "")} ${reference_id} ${locale_code} ${field}: ${value}`
          )
      )
    /** Only the values, for pages where that is enough. */
    const values = async () =>
      (await texts()).map((line) => line.slice(line.indexOf(": ") + 2)).sort()

    /** Writes a text as Medusa's own screen does. */
    const editInMedusa = async (
      row: { reference: string; reference_id: string; locale_code: string },
      translations: Record<string, string>
    ) => {
      const [found] = await medusa().listTranslations(row)
      const { status } = await api.post(
        "/admin/translations/batch",
        found
          ? { update: [{ id: found.id, translations }] }
          : { create: [{ ...row, translations }] },
        admin
      )
      expect(status).toBe(200)
    }
    const editHeading = async (id: string, heading: string) =>
      await editInMedusa(
        {
          reference: "storefront_studio_hero",
          reference_id: id,
          locale_code: "de-DE",
        },
        { heading }
      )

    /** Switches fields of a model on in Medusa's settings, and the others off. */
    const switchOn = async (entity_type: string, fields: string[]) => {
      const [{ id }] = await medusa().listTranslationSettings({ entity_type })
      await medusa().updateTranslationSettings({ id, fields })
    }

    const until = async (isDone: () => Promise<boolean>) => {
      for (let tries = 0; tries < 100 && !(await isDone()); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }

    /** Runs a workflow whose last step fails. */
    const failLater = async (run: Promise<unknown>) =>
      await expect(run).rejects.toMatchObject({ message: "A later step" })
    const failToPublish = async (id: string, revision: number) =>
      await failLater(
        failingPublishWorkflow(getContainer()).run({
          input: { id, revision, user_id: null },
        })
      )

    beforeEach(async () => {
      meanwhile = async () => undefined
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
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    describe("publishing", () => {
      it("writes the texts of the page, its fields and its blocks", async () => {
        const entry = await create({
          ...page("Hallo"),
          translations: {
            "de-DE": {
              title: text("Über uns"),
              fields: { seo_title: text("Über") },
            },
            // Off, and not a language of the store: both can come back.
            "fr-FR": { is_enabled: false, title: text("À propos") },
          },
        })
        // Nothing before the publish: Medusa has no drafts.
        expect(await stored()).toEqual([])

        await publish(entry.id)

        const [{ id: pageId }] = await service().listStorefrontStudioPages()
        const [{ id: heroId }] = entry.draft.blocks
        expect(await stored()).toMatchObject([
          {
            reference: "storefront_studio_entry",
            reference_id: entry.id,
            locale_code: "de-DE",
            translations: { title: "Über uns" },
            translated_field_count: 1,
          },
          { locale_code: "fr-FR", translations: { title: "À propos" } },
          {
            reference: "storefront_studio_hero",
            reference_id: heroId,
            translations: { heading: "Hallo" },
          },
          {
            reference: "storefront_studio_page",
            reference_id: pageId,
            translations: { seo_title: "Über" },
          },
        ])
      })

      it("writes nothing that Medusa has already", async () => {
        const { id } = await createLive(page("Hallo"))
        const before = await stored()

        await publish(id)

        expect(await stored()).toEqual(before)
      })

      it("empties a text that was removed", async () => {
        const { id, draft } = await createLive({
          ...page("Hallo", [
            {
              type: "hero",
              fields: { heading: "Hello", text: "World" },
              translations: {
                "de-DE": { heading: text("Hallo"), text: text("Welt") },
              },
            },
          ]),
        })
        const [block] = draft.blocks

        // One text of the block, and the page's own in the whole language.
        await save(id, 1, {
          ...page("Hallo"),
          translations: {},
          blocks: [
            { ...block, translations: { "de-DE": { text: text("Welt") } } },
          ],
        })
        expect(await values()).toHaveLength(4)
        await publish(id, 2)

        expect(await stored()).toMatchObject([
          { translations: { title: "" }, translated_field_count: 0 },
          {
            translations: { heading: "", text: "Welt" },
            translated_field_count: 1,
          },
          { translations: { seo_title: "" } },
        ])
      })

      it("deletes the translations of a block that was removed", async () => {
        const { id, draft } = await createLive(
          page("Hallo", [hero("A", "A de"), hero("B", "B de")])
        )
        const [a, b] = draft.blocks

        await save(id, 1, page("Hallo", [b, hero("C", "C de")]))
        await publish(id, 2)

        const heroes = (await stored()).filter(
          ({ reference }) => reference === "storefront_studio_hero"
        )
        expect(heroes.map((row) => row.translations.heading).sort()).toEqual([
          "B de",
          "C de",
        ])
        expect(heroes.map((row) => row.reference_id)).not.toContain(a.id)
      })

      it("writes the text of a field that is switched off in Medusa", async () => {
        const { id, draft } = await createLive(page("Hallo"))
        await switchOn("storefront_studio_hero", ["text"])

        await save(id, 1, page("Moin", [hero("Hello", "Moin", draft.blocks[0].id)]))
        await publish(id, 2)

        expect(await values()).toEqual(["Moin", "Moin seo", "Moin title"])
      })

      it("works for many pages at once", async () => {
        // More than there are connections to the database.
        const ids: string[] = []
        for (let index = 0; index < 25; index++) {
          const { id } = await create({
            ...page(`de ${index}`),
            slug: `page-${index}`,
          })
          ids.push(id)
        }

        await Promise.all(ids.map((id) => publish(id)))

        expect(await values()).toHaveLength(75)
      })

      it("works for many publishes of a page whose texts are being written", async () => {
        const { id } = await create(page("Hallo"))
        const changeTexts = service().changeTexts.bind(service())
        const started = jest.spyOn(service(), "publishEntry")
        // More than there are connections to the database.
        const count = 25
        let others: Promise<unknown> = Promise.resolve()
        jest
          .spyOn(service(), "changeTexts")
          .mockImplementationOnce(async (change, run) =>
            // The page is locked, and its texts are not written yet.
            changeTexts(change, async (state, isCurrent) => {
              others = Promise.all(
                Array.from({ length: count }, async () => await publish(id))
              )
              await until(async () => started.mock.calls.length > count)
              // Time to take a connection and to wait for the lock.
              await new Promise((resolve) => setTimeout(resolve, 500))
              return await run(state, isCurrent)
            })
          )

        await publish(id)
        expect(started).toHaveBeenCalledTimes(count + 1)
        await others

        expect(await values()).toEqual(["Hallo", "Hallo seo", "Hallo title"])
        expect((await get(`/${id}/versions`)).data.count).toBe(count + 1)
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "published",
          medusa_edits: [],
        })
      })
    })

    describe("two publishes of one page at once", () => {
      /**
       * Starts `second` when the first publish has made its content live and is
       * about to write its texts, and goes on when that is live too.
       */
      const overtake = async (
        id: string,
        revision: number,
        second: () => Promise<unknown>
      ) => {
        const changeTexts = service().changeTexts.bind(service())
        let overtaking: Promise<unknown> | undefined
        jest
          .spyOn(service(), "changeTexts")
          .mockImplementationOnce(async (change, run) => {
            const [, count] = await service().listAndCountVersions(id, {
              skip: 0,
              take: 1,
            })
            overtaking = second()
            await until(async () => {
              const { rows } = await dbConnection.raw(
                `select count(*)::int as count from storefront_studio_entry_version
                 where entry_id = ? and status = 'published'`,
                [id]
              )
              return rows[0].count > count
            })
            return await changeTexts(change, run)
          })
        const first = await post(`/${id}/publish`, { revision })
        const answer = await overtaking
        expect(first.status).toBe(200)
        return answer
      }

      it("leaves the texts of the last one", async () => {
        const { id, draft } = await createLive(page("eins"))
        const [block] = draft.blocks
        await save(id, 1, page("zwei", [hero("Hello", "zwei", block.id), hero("X", "X de")]))

        await overtake(id, 2, async () => {
          await save(id, 2, page("drei", [hero("Hello", "drei", block.id)]))
          await publish(id, 3)
        })

        expect(await values()).toEqual(["drei", "drei seo", "drei title"])
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "published",
          medusa_edits: [],
        })
      })

      it("does the same for a page that was offline", async () => {
        const { id } = await createLive(page("eins"))
        await post(`/${id}/unpublish`)
        await save(id, 1, page("zwei"))

        await overtake(id, 2, async () => await publish(id, 2))

        expect(await values()).toEqual(["zwei", "zwei seo", "zwei title"])
        expect((await get(`/${id}`)).data.entry.medusa_edits).toEqual([])
      })

      it("leaves the texts of the first when the last one fails", async () => {
        const { id, draft } = await createLive(page("eins"))
        const [block] = draft.blocks
        const withHero = (german: string) =>
          page(german, [hero("Hello", german, block.id)])
        await save(id, 1, withHero("zwei"))

        await overtake(id, 2, async () => {
          await save(id, 2, withHero("drei"))
          await failToPublish(id, 3)
        })

        expect((await get(`/${id}/versions`)).data.count).toBe(2)
        expect(await values()).toEqual(["zwei", "zwei seo", "zwei title"])
        expect((await get(`/${id}`)).data.entry.medusa_edits).toEqual([])
      })
    })

    describe("a later step that fails", () => {
      it("puts back the old texts, also ones that did not exist", async () => {
        const { id, draft } = await createLive(
          page("alt", [hero("A", "A de"), hero("B"), hero("C", "C de")])
        )
        const [a, b, c] = draft.blocks
        await save(id, 1, {
          ...page("neu", [
            // Another text, a first one, and a block that comes and goes.
            hero("A", "A neu", a.id),
            hero("B", "B neu", b.id),
            hero("D", "D neu"),
          ]),
          translations: {
            // The title is removed.
            "de-DE": { fields: { seo_title: text("neu seo") } },
            "fr-FR": { title: text("nouveau") },
          },
        })
        const before = await texts()
        let between: string[] = []
        meanwhile = async () => {
          between = await values()
        }

        await failToPublish(id, 2)

        // The texts had been written.
        expect(between).toEqual([
          "A neu",
          "B neu",
          "D neu",
          "neu seo",
          "nouveau",
        ])
        expect(await texts()).toEqual(before)
        expect(before.some((line) => line.includes(c.id))).toBe(true)
        // They belong to the version that is live again.
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "changed",
          medusa_edits: [],
        })
        await publish(id, 2)
        expect(await values()).toEqual(between)
      })

      it("gives the draft its replaces back", async () => {
        const { id, draft } = await createLive(page("alt"))
        const [block] = draft.blocks
        await editHeading(block.id, "Edited")
        const heading = { value: "neu", replaces: "Edited" }
        const saved = await save(
          id,
          1,
          page("alt", [
            {
              ...hero("Hello", undefined, block.id),
              translations: { "de-DE": { heading } },
            },
          ])
        )

        await failToPublish(id, 2)

        const { entry } = (await get(`/${id}`)).data
        expect(entry.draft).toEqual(saved.draft)
        expect(entry.draft.blocks[0].translations["de-DE"].heading).toMatchObject(
          heading
        )
        await publish(id, 2)
        expect(await values()).toEqual(["alt seo", "alt title", "neu"])
      })

      it("leaves nothing of a page that was never live", async () => {
        const { id } = await create(page("Hallo"))

        await failToPublish(id, 1)

        expect(await stored()).toEqual([])
      })

      it("leaves a text that was edited in Medusa since", async () => {
        const { id, draft } = await createLive(page("alt"))
        const [block] = draft.blocks
        await save(id, 1, page("neu", [hero("Hello", "neu", block.id)]))
        meanwhile = async () => await editHeading(block.id, "Edited")

        await failToPublish(id, 2)

        expect(await values()).toEqual(["Edited", "alt seo", "alt title"])
        expect((await get(`/${id}`)).data.entry.medusa_edits).toMatchObject([
          { published: "alt", medusa: "Edited" },
        ])
      })

      it("leaves the texts of what someone else published since", async () => {
        const { id } = await createLive(page("alt"))
        await save(id, 1, page("neu"))
        meanwhile = async () => {
          await save(id, 2, page("neuer"))
          await publish(id, 3)
        }

        await failToPublish(id, 2)

        expect(await values()).toEqual(["neuer", "neuer seo", "neuer title"])
      })

      it("removes the texts when another page took the old address", async () => {
        const { id } = await createLive(page("alt"))
        await save(id, 1, { ...page("neu"), slug: "about-us" })
        const other = await create({ title: "Other", slug: "about" })
        meanwhile = async () => await publish(other.id)

        await failToPublish(id, 2)

        expect((await get(`/${id}`)).data.entry.status).toBe("draft")
        expect(await stored()).toEqual([])
      })
    })

    describe("Medusa's own failure", () => {
      it("undoes the publish, with what was written before it", async () => {
        const { id, draft } = await createLive(page("alt"))
        await save(
          id,
          1,
          page("neu", [hero("Hello", "neu", draft.blocks[0].id), hero("B", "B")])
        )
        const before = await texts()
        const update = medusa().updateTranslations.bind(medusa())
        // The new block's text is written first.
        let written: string[] = []
        jest
          .spyOn(medusa(), "updateTranslations")
          .mockImplementation(async (data: any) => {
            if (written.length === 0 && data[0].translations) {
              written = await values()
              throw new Error("Medusa failed")
            }
            return await (update as any)(data)
          })

        const { status } = await post(`/${id}/publish`, { revision: 2 })

        expect(status).toBe(500)
        expect(written).toContain("B")
        expect(await texts()).toEqual(before)
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "changed",
          medusa_edits: [],
        })
        expect((await get(`/${id}/versions`)).data.count).toBe(1)
      })

      it("does not keep the page from being put back", async () => {
        const { id } = await createLive(page("alt"))
        await save(id, 1, page("neu"))
        const error = jest
          .spyOn(
            getContainer().resolve(ContainerRegistrationKeys.LOGGER),
            "error"
          )
          .mockImplementation(() => undefined as never)
        meanwhile = async () => {
          jest
            .spyOn(medusa(), "listTranslations")
            .mockRejectedValueOnce(new Error("Medusa failed"))
        }

        await failToPublish(id, 2)

        expect((await get(`/${id}`)).data.entry.status).toBe("changed")
        expect((await get(`/${id}/versions`)).data.count).toBe(1)
        expect(error).toHaveBeenCalledWith(expect.stringContaining(id))
      })
    })

    describe("unpublishing", () => {
      it("deletes the texts, also those edited in Medusa", async () => {
        const { id, draft } = await createLive(page("Hallo"))
        await createLive({ ...page("Andere"), slug: "other" })
        await editHeading(draft.blocks[0].id, "Edited")

        expect((await post(`/${id}/unpublish`)).status).toBe(200)

        expect(await values()).toEqual(["Andere", "Andere seo", "Andere title"])

        // What Medusa had before is not an edit when the page comes back.
        await publish(id)
        expect(await values()).toHaveLength(6)
        expect((await get(`/${id}`)).data.entry.medusa_edits).toEqual([])
      })

      it("puts them back when a later step fails", async () => {
        const { id, draft } = await createLive(page("Hallo"))
        await editHeading(draft.blocks[0].id, "Edited")
        await switchOn("storefront_studio_page", ["seo_image"])
        const before = await texts()
        expect(before).toHaveLength(3)
        let between: Row[] | undefined
        meanwhile = async () => {
          between = await stored()
        }

        await failLater(
          failingUnpublishWorkflow(getContainer()).run({ input: { id } })
        )

        expect(between).toEqual([])
        expect(await texts()).toEqual(before)
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "published",
          medusa_edits: [{ published: "Hallo", medusa: "Edited" }],
        })
      })
    })

    describe("deleting", () => {
      it("deletes the texts of a live page", async () => {
        const { id } = await createLive(page("Hallo"))
        await createLive({ ...page("Andere"), slug: "other" })

        expect((await remove(`/${id}`)).status).toBe(200)

        expect(await values()).toEqual(["Andere", "Andere seo", "Andere title"])
      })

      it("deletes a text that was made in Medusa for a page that is offline", async () => {
        const { id } = await create(page("Hallo"))
        await editInMedusa(
          {
            reference: "storefront_studio_entry",
            reference_id: id,
            locale_code: "de-DE",
          },
          { title: "Wir" }
        )
        expect(await values()).toEqual(["Wir"])

        expect((await remove(`/${id}`)).status).toBe(200)

        expect(await stored()).toEqual([])
      })

      it("puts them back when the page itself cannot be deleted", async () => {
        const { id } = await createLive(page("Hallo"))
        const before = await texts()
        // Fails on the commit, after everything else.
        await dbConnection.raw(
          `create function test_refuse() returns trigger language plpgsql as
           $$ begin raise exception 'Refused'; end $$`
        )
        await dbConnection.raw(
          `create constraint trigger test_refuse
           after delete on storefront_studio_entry
           deferrable initially deferred
           for each row execute function test_refuse()`
        )
        const deleted = jest.spyOn(medusa(), "deleteTranslations")
        try {
          expect((await remove(`/${id}`)).status).toBe(500)
        } finally {
          await dbConnection.raw("drop function test_refuse cascade")
        }

        expect(deleted).toHaveBeenCalledTimes(1)
        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "published",
          medusa_edits: [],
        })
        expect(await texts()).toEqual(before)
      })

      it("leaves the texts of a page that is in use", async () => {
        const { id } = await createLive(page("Hallo"))
        await rowsOf(service(), "Placement").create({
          entry_id: id,
          role: "homepage",
          sales_channel_id: null,
        })

        expect((await remove(`/${id}`)).data.code).toBe("entry_in_use")

        expect(await values()).toHaveLength(3)
      })

      it("is permanent when a later step fails, for the texts too", async () => {
        const { id } = await createLive(page("Hallo"))

        await failLater(
          failingDeleteWorkflow(getContainer()).run({ input: { id } })
        )

        expect((await get(`/${id}`)).status).toBe(404)
        expect(await stored()).toEqual([])
      })

      it("deletes the texts when the creation of a page is undone", async () => {
        meanwhile = async (id) => {
          await publish(id)
          expect(await values()).toHaveLength(3)
        }

        await failLater(
          failingCreateWorkflow(getContainer()).run({
            input: { type: "page", content: page("Hallo"), user_id: null },
          })
        )

        expect((await get("")).data.count).toBe(0)
        expect(await stored()).toEqual([])
      })
    })
  },
})
