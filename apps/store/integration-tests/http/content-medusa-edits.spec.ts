import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import { storefrontStudioPublishEntryWorkflow } from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/entries"

/** What happens between a publish's check and its writes. */
let afterCheck: () => Promise<unknown> = async () => undefined

storefrontStudioPublishEntryWorkflow.hooks.validate(async () => {
  await afterCheck()
})

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }

    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string) =>
      await api.get(`${URL}${path}`, admin).catch(({ response }) => response)
    const post = async (path: string, body: object = {}) =>
      await api
        .post(`${URL}${path}`, body, admin)
        .catch(({ response }) => response)

    const editsOf = async (id: string): Promise<Row[]> =>
      (await get(`/${id}`)).data.entry.medusa_edits
    const save = async (id: string, revision: number, content: object) => {
      const { status, data } = await post(`/${id}`, { revision, ...content })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry as Row
    }
    const publish = async (id: string, revision: number) => {
      const { status, data } = await post(`/${id}/publish`, { revision })
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry as Row
    }
    /** The paths at which a publish is refused for an edit. */
    const refusal = async (id: string, revision: number): Promise<string[]> => {
      const { status, data } = await post(`/${id}/publish`, { revision })
      expect(status).toBe(400)
      expect(data.code).toBe("invalid_content")
      for (const error of data.errors) {
        expect(error).toEqual({
          path: expect.any(String),
          code: "changed_in_medusa",
          message: expect.any(String),
        })
      }
      return data.errors.map(({ path }: Row) => path)
    }

    const text = (value: string, replaces?: string) => ({
      value,
      ...(replaces !== undefined && { replaces }),
    })
    const richText = (value: string, attrs?: object) =>
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            ...(attrs && { attrs }),
            content: [{ type: "text", text: value }],
          },
        ],
      })

    /** The live page of most tests: its ids, and a draft with other texts. */
    let id: string
    let heroId: string
    let richId: string
    const content = (german: {
      title?: object
      seo_title?: object
      heading?: object
      rich?: object
    }) => ({
      title: "About",
      slug: "about",
      fields: { seo_title: "About" },
      translations: {
        "de-DE": {
          title: german.title,
          fields: { seo_title: german.seo_title },
        },
      },
      blocks: [
        {
          ...(heroId && { id: heroId }),
          type: "hero",
          fields: { heading: "Hello" },
          translations: { "de-DE": { heading: german.heading } },
        },
        {
          ...(richId && { id: richId }),
          type: "rich_text",
          fields: { content: richText("Hi") },
          translations: { "de-DE": { content: german.rich } },
        },
      ],
    })
    const published = {
      title: text("Über uns"),
      seo_title: text("Über"),
      heading: text("Hallo"),
      rich: text(richText("Hallo")),
    }

    const pageId = async (): Promise<string> => {
      const { rows } = await dbConnection.raw(
        "select id from storefront_studio_page"
      )
      return rows[0].id
    }

    /** Writes texts as Medusa's own screen does. */
    const edit = async (
      reference: string,
      reference_id: string,
      translations: Record<string, string>,
      locale_code = "de-DE"
    ) => {
      const [found] = await medusa().listTranslations({
        reference_id,
        locale_code,
      })
      const row = {
        reference: `storefront_studio_${reference}`,
        reference_id,
        locale_code,
      }
      const { status } = await api.post(
        "/admin/translations/batch",
        found
          ? { update: [{ id: found.id, translations }] }
          : { create: [{ ...row, translations }] },
        admin
      )
      expect(status).toBe(200)
    }
    const editHeading = async (heading: string) =>
      await edit("hero", heroId, { heading })

    /** A text as Medusa has it. */
    const inMedusa = async (
      reference_id: string,
      field: string,
      locale_code = "de-DE"
    ) => {
      const [row] = await medusa().listTranslations({
        reference_id,
        locale_code,
      })
      return row?.translations[field]
    }

    const headingPath = () => `blocks.${heroId}.translations.de-DE.heading`

    beforeEach(async () => {
      afterCheck = async () => undefined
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

      heroId = richId = ""
      const created = await post("", { type: "page", ...content(published) })
      expect(created.data.warnings.map(({ code }: Row) => code)).toEqual([
        "unknown_locale",
      ])
      id = created.data.entry.id
      ;[heroId, richId] = created.data.entry.draft.blocks.map(
        (block: Row) => block.id
      )
      await publish(id, 1)
    })

    describe("the admin entry", () => {
      it("lists each text that differs from the published one", async () => {
        expect(await editsOf(id)).toEqual([])

        await edit("entry", id, { title: "Wir" })
        await edit("page", await pageId(), {
          seo_title: "",
          seo_description: "Neu",
        })
        await editHeading("Moin")
        await edit("hero", heroId, { heading: "Bonjour" }, "fr-FR")

        const { entry } = (await get(`/${id}`)).data
        expect(entry.status).toBe("published")
        expect(entry.medusa_edits).toHaveLength(5)
        expect(entry.medusa_edits).toEqual(
          expect.arrayContaining([
            {
              path: "translations.de-DE.title",
              locale: "de-DE",
              published: "Über uns",
              medusa: "Wir",
            },
            {
              path: "translations.de-DE.fields.seo_title",
              locale: "de-DE",
              published: "Über",
              medusa: "",
            },
            {
              path: "translations.de-DE.fields.seo_description",
              locale: "de-DE",
              published: "",
              medusa: "Neu",
            },
            {
              path: headingPath(),
              locale: "de-DE",
              published: "Hallo",
              medusa: "Moin",
            },
            {
              path: `blocks.${heroId}.translations.fr-FR.heading`,
              locale: "fr-FR",
              published: "",
              medusa: "Bonjour",
            },
          ])
        )

        // Every answer with one entry has them, and a list does not.
        const saved = await save(id, 1, content(published))
        expect(saved.medusa_edits).toEqual(entry.medusa_edits)
        expect((await get("")).data.entries[0]).not.toHaveProperty(
          "medusa_edits"
        )
        const copy = await post(`/${id}/duplicate`)
        expect(copy.data.entry.medusa_edits).toEqual([])
      })

      it("has none for a page that is not live", async () => {
        await editHeading("Moin")
        const { data } = await post(`/${id}/unpublish`)
        expect(data.entry.medusa_edits).toEqual([])
        // Of the page's row, which stays.
        await edit("entry", id, { title: "Wir" })
        expect(await editsOf(id)).toEqual([])
      })

      it("says that they are not known when Medusa's texts cannot be read", async () => {
        await editHeading("Moin")
        const error = jest
          .spyOn(
            getContainer().resolve(ContainerRegistrationKeys.LOGGER),
            "error"
          )
          .mockImplementation(() => undefined as never)
        const list = jest
          .spyOn(medusa(), "listTranslations")
          .mockRejectedValue(new Error("Medusa failed"))
        try {
          // The change is saved, and the answer says so.
          const saved = await save(id, 1, content(published))
          expect(saved.draft.revision).toBe(2)
          expect(saved.medusa_edits).toBeNull()

          const { status, data } = await get(`/${id}`)
          expect(status).toBe(200)
          expect(data.entry.medusa_edits).toBeNull()
          expect(error).toHaveBeenCalledWith(expect.stringContaining(id))
        } finally {
          list.mockRestore()
          error.mockRestore()
        }

        expect(await editsOf(id)).toMatchObject([{ medusa: "Moin" }])
      })

      it("leaves out a language that a draft cannot have", async () => {
        await edit("hero", heroId, { heading: "X" }, "zh-Hans-CN-x1")
        expect(await editsOf(id)).toEqual([])
        await publish(id, 1)
      })
    })

    describe("publishing", () => {
      it("is refused at each edit, and changes nothing", async () => {
        await edit("entry", id, { title: "Wir" })
        await editHeading("Moin")
        await save(id, 1, content({ ...published, heading: text("Servus") }))

        // With the draft's other problems.
        const broken = content(published)
        await save(id, 2, { ...broken, title: "" })
        const { data } = await post(`/${id}/publish`, { revision: 3 })
        expect(data.errors.map(({ path, code }: Row) => [path, code])).toEqual([
          ["translations.de-DE.title", "changed_in_medusa"],
          [headingPath(), "changed_in_medusa"],
          ["title", "required"],
        ])

        // Also for a revision that is live already.
        await save(id, 3, broken)
        expect(await refusal(id, 4)).toEqual([
          "translations.de-DE.title",
          headingPath(),
        ])
        expect(await inMedusa(heroId, "heading")).toBe("Moin")
        expect((await get(`/${id}/versions`)).data.count).toBe(1)
      })

      it("accepts Medusa's text as the draft's", async () => {
        await editHeading("Moin")
        // A draft leaves out what the server does not know.
        const sent = richText("Moin", { indent: 1 })
        await edit("rich_text", richId, { content: sent })
        await edit("page", await pageId(), { seo_title: "" })

        const { draft } = await save(
          id,
          1,
          content({
            title: published.title,
            heading: text("Moin"),
            rich: text(sent),
          })
        )
        await publish(id, 2)

        expect(await inMedusa(heroId, "heading")).toBe("Moin")
        expect(await inMedusa(richId, "content")).toBe(
          draft.blocks[1].translations["de-DE"].content.value
        )
        expect(await editsOf(id)).toEqual([])
      })

      it("overwrites the text that the draft names in replaces", async () => {
        await editHeading("Moin")
        await edit("entry", id, { title: "Wir" })
        await edit("page", await pageId(), { seo_title: "" })
        await edit("rich_text", richId, { content: "<p>Broken" })

        const { draft } = await save(
          id,
          1,
          content({
            // Removes the title, with Medusa's text.
            title: text("", "Wir"),
            seo_title: text("Über", ""),
            heading: text("Servus", "Moin"),
            rich: text(richText("Hallo"), "<p>Broken"),
          })
        )
        expect(draft.translations["de-DE"].title).toEqual({
          value: "",
          original: "About",
          replaces: "Wir",
        })
        await publish(id, 2)

        expect(await inMedusa(id, "title")).toBe("")
        expect(await inMedusa(await pageId(), "seo_title")).toBe("Über")
        expect(await inMedusa(heroId, "heading")).toBe("Servus")
        expect(await inMedusa(richId, "content")).toBe(richText("Hallo"))
        expect(await editsOf(id)).toEqual([])
      })

      it("is refused when the text changes again after replaces", async () => {
        await editHeading("Moin")
        await save(
          id,
          1,
          content({ ...published, heading: text("Servus", "Moin") })
        )
        await editHeading("Tach")

        expect(await refusal(id, 2)).toEqual([headingPath()])
        expect(await inMedusa(heroId, "heading")).toBe("Tach")
      })

      it("ignores replaces for a revision that is live already", async () => {
        await editHeading("Moin")
        await save(
          id,
          1,
          content({ ...published, heading: text("Servus", "Moin") })
        )
        await publish(id, 2)
        await publish(id, 2)

        await editHeading("Moin")

        expect(await refusal(id, 2)).toEqual([headingPath()])
      })

      it("uses replaces up, so that the next revision overwrites no later edit", async () => {
        const seoTitlePath = "translations.de-DE.fields.seo_title"
        const editBoth = async () => {
          await editHeading("Moin")
          await edit("page", await pageId(), { seo_title: "" })
        }
        await editBoth()
        const sent = await save(
          id,
          1,
          content({
            ...published,
            seo_title: text("Über", ""),
            heading: text("Servus", "Moin"),
          })
        )
        expect(JSON.stringify(sent.draft)).toContain("replaces")

        const answer = await publish(id, 2)

        const { draft } = (await get(`/${id}`)).data.entry
        expect(JSON.stringify(draft)).not.toContain("replaces")
        expect(answer.draft).toEqual(draft)
        expect(draft).toMatchObject({
          revision: 2,
          saved_at: sent.draft.saved_at,
        })

        // The draft is sent back whole, with another change.
        const { saved_at: _at, saved_by: _by, ...whole } = draft
        await save(id, 2, {
          ...whole,
          fields: { ...whole.fields, seo_description: "New" },
        })
        await editBoth()

        expect(await refusal(id, 3)).toEqual([seoTitlePath, headingPath()])
        expect(await inMedusa(heroId, "heading")).toBe("Moin")
        expect(await inMedusa(await pageId(), "seo_title")).toBe("")
      })

      it("is undone for an edit made between the check and the write", async () => {
        await save(id, 1, content({ ...published, heading: text("Servus") }))
        afterCheck = async () => await editHeading("Moin")

        expect(await refusal(id, 2)).toEqual([headingPath()])

        expect((await get(`/${id}`)).data.entry).toMatchObject({
          status: "changed",
          medusa_edits: [{ published: "Hallo", medusa: "Moin" }],
        })
        expect((await get(`/${id}/versions`)).data.count).toBe(1)
        const { rows } = await dbConnection.raw(
          "select texts_version_id from storefront_studio_entry"
        )
        expect(rows[0].texts_version_id).toEqual(expect.any(String))
      })

      it("leaves out a field that is switched off in Medusa", async () => {
        await editHeading("Moin")
        const [settings] = await medusa().listTranslationSettings({
          entity_type: "storefront_studio_hero",
        })
        const switchTo = async (fields: string[]) =>
          await medusa().updateTranslationSettings({ id: settings.id, fields })
        await switchTo(settings.fields.filter((name) => name !== "heading"))

        expect(await editsOf(id)).toEqual([])
        await save(id, 1, content({ ...published, heading: text("Servus") }))
        await publish(id, 2)

        // The edit is not lost: it is back with the field.
        await switchTo(settings.fields)
        expect(await editsOf(id)).toEqual([
          {
            path: headingPath(),
            locale: "de-DE",
            published: "Servus",
            medusa: "Moin",
          },
        ])
      })

      it("removes an edited text with its block", async () => {
        await editHeading("Moin")
        const { blocks, ...rest } = content(published)
        const saved = await save(id, 1, { ...rest, blocks: [blocks[1]] })
        // Still live, so it is still listed.
        expect(saved.medusa_edits).toMatchObject([{ path: headingPath() }])

        await publish(id, 2)

        expect(await inMedusa(heroId, "heading")).toBeUndefined()
        expect(await editsOf(id)).toEqual([])
      })

      it("notices edits of a page that was published before there were translations", async () => {
        await dbConnection.raw(
          "update storefront_studio_entry set texts_version_id = null"
        )
        await dbConnection.raw(
          `update storefront_studio_entry_version
           set content = content - 'translations' || jsonb_build_object(
             'blocks', (select jsonb_agg(block - 'translations')
                        from jsonb_array_elements(content->'blocks') block))`
        )
        await medusa().deleteTranslations(
          (await medusa().listTranslations({})).map((row) => row.id)
        )
        expect(await editsOf(id)).toEqual([])

        await editHeading("Moin")

        expect(await editsOf(id)).toMatchObject([
          { path: headingPath(), published: "", medusa: "Moin" },
        ])
        expect(await refusal(id, 1)).toEqual([headingPath()])
        await save(id, 1, content({ heading: text("Moin") }))
        await publish(id, 2)
      })
    })

    it("leaves replaces out of a copy and of a restored version", async () => {
      await editHeading("Moin")
      await edit("entry", id, { title: "Wir" })
      await save(
        id,
        1,
        content({
          ...published,
          title: text("", "Wir"),
          heading: text("Servus", "Moin"),
        })
      )
      await publish(id, 2)
      const version = (await get(`/${id}/versions/2`)).data.version
      expect(version.blocks[0].translations["de-DE"].heading.replaces).toBe(
        "Moin"
      )

      for (const { data } of [
        await post(`/${id}/duplicate`),
        await post(`/${id}/versions/2/restore`, { revision: 2 }),
      ]) {
        const { translations, blocks } = data.entry.draft
        expect(translations["de-DE"]).not.toHaveProperty("title")
        expect(blocks[0].translations["de-DE"].heading).toEqual({
          value: "Servus",
          original: "Hello",
        })
      }
    })
  },
})
