import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import {
  ImageEvents,
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioDeleteImageWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioSaveImageWorkflow,
  storefrontStudioSetPlacementWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const HOME = "/store/content/home"
const PAGES = "/store/content/entries/page"
const PREVIEW = "/store/content/preview"
const IMAGES = "/admin/content/images"
const GERMAN = "?locale=de-DE"

const failStep = createStep(
  "test-fail-store-images",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingSaveWorkflow = createWorkflow(
  "failing-store-image-save",
  function (input: { id: string; alt: string }) {
    const saved = storefrontStudioSaveImageWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(saved)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    let storefront: Config
    let admin: Config
    /** The data of the events about images. */
    let events: Row[]

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a storefront's request, which has to succeed. */
    const get = async (path: string, headers: Config["headers"] = {}) => {
      const { status, data } = await api
        .get(path, { headers: { ...storefront.headers, ...headers } })
        .catch(({ response }) => response)
      expect({ path, status, message: data.message }).toEqual({
        path,
        status: 200,
      })
      return data as Row
    }
    const visit = async (path: string): Promise<Row> => (await get(path)).entry

    /** Adds an image without a file: this is not about files. */
    const addImage = async (name: string, measures: object = {}) => {
      const { id } = await service().createImage({
        id: `sfimage_${name}`,
        file_id: `file_${name}`,
        url: `https://files.example.com/${name}.png`,
        name,
        type: "image/png",
        size: 70,
        width: 300,
        height: 200,
        created_by: null,
        ...measures,
      })
      return id
    }
    /** Changes the texts of an image through the admin's route. */
    const describeImage = async (id: string, body: object) => {
      const { status } = await api
        .post(`${IMAGES}/${id}`, body, admin)
        .catch(({ response }) => response)
      expect(status).toBe(200)
    }
    /** An image of `addImage` as a storefront gets it. */
    const shown = (name: string, alt = "") => ({
      url: `https://files.example.com/${name}.png`,
      alt,
      width: 300,
      height: 200,
    })

    const create = async (content: object) => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({ input: { type: "page", content, user_id: null } })
      return result.entry
    }
    const save = async (id: string, revision: number, content: object) =>
      await storefrontStudioSaveDraftWorkflow(getContainer()).run({
        input: { id, revision, content, user_id: null },
      })
    const publish = async (id: string, revision = 1) => {
      const { result } = await storefrontStudioPublishEntryWorkflow(
        getContainer()
      ).run({ input: { id, revision, user_id: null } })
      return result.entry
    }
    const createLive = async (content: object) =>
      await publish((await create(content)).id)
    const makeHomepage = async (id: string) =>
      await storefrontStudioSetPlacementWorkflow(getContainer()).run({
        input: { role: "homepage", sales_channel_id: null, entry_id: id },
      })

    /** As if an image went missing without the plugin. */
    const loseImage = async (id: string) =>
      await dbConnection.raw(
        "delete from storefront_studio_image where id = ?",
        [id]
      )
    /** Changes a German text as Medusa's own screen does. */
    const editInMedusa = async (
      referenceId: string,
      translations: Record<string, string>
    ) => {
      const [{ id }] = await medusa().listTranslations({
        reference_id: referenceId,
        locale_code: "de-DE",
      })
      const { status } = await api.post(
        "/admin/translations/batch",
        { update: [{ id, translations }] },
        admin
      )
      expect(status).toBe(200)
    }

    const value = (text: string) => ({ value: text })
    /** A page whose Hero and sharing image are these, also in German. */
    const about = (
      { image = "", seo_image = "" }: { image?: string; seo_image?: string },
      german: { image?: string; seo_image?: string } = {}
    ) => ({
      title: "About",
      slug: "about",
      fields: { seo_image },
      translations: {
        "de-DE": {
          title: value("Über uns"),
          fields: german.seo_image
            ? { seo_image: value(german.seo_image) }
            : {},
        },
      },
      blocks: [
        {
          type: "hero",
          fields: { heading: "Hello", image },
          translations: {
            "de-DE": {
              heading: value("Hallo"),
              ...(german.image && { image: value(german.image) }),
            },
          },
        },
      ],
    })
    const heroImage = ({ blocks }: Row) => blocks[0].fields.image

    const record = async ({ data }: { data: Row }) => {
      events.push(data)
    }

    beforeEach(async () => {
      events = []
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } })
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channels[0].id] },
      })
      storefront = { headers: { "x-publishable-api-key": keys[0].token } }

      const anna = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: anna })
      await createUserAccountWorkflow(container).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: anna.email },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", anna)
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      // The language of the original is `en-US`.
      await stores.updateStores(id, {
        supported_locales: ["fr-FR", "de-DE", "en-US"].map((locale_code) => ({
          locale_code,
        })),
      })
      container
        .resolve(Modules.EVENT_BUS)
        .subscribe(ImageEvents.UPDATED, record as never, {
          subscriberId: "test-image-updated",
        })
    })

    afterEach(() => {
      getContainer()
        .resolve(Modules.EVENT_BUS)
        .unsubscribe(ImageEvents.UPDATED, record as never, {
          subscriberId: "test-image-updated",
        })
      jest.restoreAllMocks()
    })

    describe("an image in an answer", () => {
      it("is on every route, with its alt text in the language", async () => {
        const image = await addImage("linen")
        const other = await addImage("wool")
        await describeImage(image, {
          alt: "Linen",
          translations: { "de-DE": "Leinen" },
        })
        await describeImage(other, { alt: "Wool" })
        const { id } = await createLive(about({ image, seo_image: other }))
        await makeHomepage(id)
        const { data } = await api.post(
          `/admin/content/entries/${id}/preview-token`,
          {},
          admin
        )
        const preview = async (query: string) =>
          (
            await get(`${PREVIEW}/${id}${query}`, {
              "x-storefront-studio-preview-token": data.token,
            })
          ).entry

        for (const [query, alt] of [
          ["", "Linen"],
          [GERMAN, "Leinen"],
          // Not translated.
          ["?locale=fr-FR", "Linen"],
          // Not one of the store's.
          ["?locale=it-IT", "Linen"],
        ]) {
          const entry = await visit(`${PAGES}/about${query}`)
          expect(heroImage(entry)).toEqual(shown("linen", alt))
          expect(entry.fields.seo_image).toEqual(shown("wool", "Wool"))
          expect(await visit(`${HOME}${query}`)).toEqual(entry)
          expect(await preview(query)).toEqual(entry)
          const { blocks: _blocks, ...listed } = entry
          expect((await get(`${PAGES}${query}`)).entries).toEqual([listed])
        }
      })

      it("can be another one in a language, with that one's alt text", async () => {
        const image = await addImage("linen")
        const german = await addImage("leinen")
        await describeImage(image, {
          alt: "Linen",
          translations: { "de-DE": "Leinen" },
        })
        await describeImage(german, {
          alt: "Linen in Germany",
          translations: { "de-DE": "Leinen in Deutschland" },
        })
        await createLive(
          about({ image, seo_image: "" }, { image: german, seo_image: german })
        )

        const original = await visit(`${PAGES}/about`)
        expect(heroImage(original)).toEqual(shown("linen", "Linen"))
        expect(original.fields.seo_image).toBeNull()
        const translated = await visit(`${PAGES}/about${GERMAN}`)
        const expected = shown("leinen", "Leinen in Deutschland")
        expect(heroImage(translated)).toEqual(expected)
        // Also where the original has none.
        expect(translated.fields.seo_image).toEqual(expected)
      })

      it("is null when it is gone, and the original's for a translation", async () => {
        const image = await addImage("linen")
        const gone = await addImage("gone")
        await createLive(about({ image, seo_image: gone }, { image: gone }))
        await loseImage(gone)

        for (const query of ["", GERMAN]) {
          const entry = await visit(`${PAGES}/about${query}`)
          expect(heroImage(entry)).toEqual(shown("linen"))
          expect(entry.fields.seo_image).toBeNull()
          expect((await get(`${PAGES}${query}`)).entries).toMatchObject([
            { fields: { seo_image: null } },
          ])
        }
      })

      it("is the original's for a broken value from Medusa's screen", async () => {
        const image = await addImage("linen")
        const german = await addImage("leinen")
        const { draft } = await createLive(about({ image }, { image: german }))
        const hero = draft.blocks[0].id!
        const imageIn = async (query: string) =>
          heroImage(await visit(`${PAGES}/about${query}`))
        expect(await imageIn(GERMAN)).toEqual(shown("leinen"))

        for (const broken of [
          "nonsense",
          "  ",
          "https://example.com/a.png",
          "a".repeat(10_000),
        ]) {
          await editInMedusa(hero, { image: broken })
          expect(await imageIn(GERMAN)).toEqual(shown("linen"))
        }
        // One that exists is live at once.
        await editInMedusa(hero, { image: german })
        expect(await imageIn(GERMAN)).toEqual(shown("leinen"))
      })

      it("has the original's alt text where Medusa's is empty or switched off", async () => {
        const image = await addImage("linen")
        await describeImage(image, {
          alt: "Linen",
          translations: { "de-DE": "Leinen" },
        })
        await createLive(about({ image }))
        const altIn = async (query: string) =>
          heroImage(await visit(`${PAGES}/about${query}`)).alt

        await editInMedusa(image, { alt: "Tuch" })
        expect(await altIn(GERMAN)).toBe("Tuch")
        await editInMedusa(image, { alt: "  " })
        expect(await altIn(GERMAN)).toBe("Linen")
        await editInMedusa(image, { alt: "Tuch" })

        const [{ id }] = await medusa().listTranslationSettings({
          entity_type: "storefront_studio_image",
        })
        await medusa().updateTranslationSettings({ id, fields: [] })

        expect(await altIn(GERMAN)).toBe("Linen")
        expect(await altIn("")).toBe("Linen")
      })

      it("can lack its measures", async () => {
        const image = await addImage("logo", { width: null, height: null })
        await createLive(about({ image }))

        expect(heroImage(await visit(`${PAGES}/about`))).toEqual({
          ...shown("logo"),
          width: null,
          height: null,
        })
      })

      it("is read once with all others of the answer", async () => {
        const image = await addImage("linen")
        const other = await addImage("wool")
        await createLive(about({ image, seo_image: image }, { image: other }))
        await createLive({
          ...about({ image, seo_image: other }),
          slug: "other",
        })
        const read = jest.spyOn(service(), "listStoreImages")

        const { entries } = await get(`${PAGES}${GERMAN}`)
        expect(entries.map(({ fields }: Row) => fields.seo_image)).toEqual([
          shown("wool"),
          shown("linen"),
        ])
        expect(read).toHaveBeenCalledTimes(1)
        await visit(`${PAGES}/about${GERMAN}`)
        expect(read).toHaveBeenCalledTimes(2)
        expect([...read.mock.calls[1][0]].sort()).toEqual([image, other])
      })
    })

    describe("the event", () => {
      /** The events since the last call, up to that of an image changed now. */
      const newEvents = async () => {
        const marker = await addImage(`marker_${Date.now()}`)
        await describeImage(marker, { alt: "Marker" })
        for (let tries = 0; tries < 100; tries++) {
          if (events.some(({ id }) => id === marker)) {
            const found = events.filter(({ id }) => id !== marker)
            events = []
            return found
          }
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
        throw new Error("There was no event")
      }

      it("is sent for the original and for a translation", async () => {
        const image = await addImage("linen")
        const { id } = await createLive(about({ image }))
        const expected = {
          id: image,
          entries: [
            { id, type: "page", product_id: null, collection_id: null, category_id: null, slug: "about", locales: [] },
          ],
        }

        await describeImage(image, { alt: "Linen" })
        expect(await newEvents()).toEqual([expected])
        await describeImage(image, { translations: { "de-DE": "Leinen" } })
        expect(await newEvents()).toEqual([expected])
        // One for a save, however many texts it changes.
        await describeImage(image, { alt: "", translations: { "de-DE": "" } })
        expect(await newEvents()).toEqual([expected])
      })

      it("is not sent when no alt text has changed", async () => {
        const image = await addImage("linen")
        await createLive(about({ image }))
        const texts = { alt: "Linen", translations: { "de-DE": "Leinen" } }
        await describeImage(image, texts)
        expect(await newEvents()).toHaveLength(1)

        await describeImage(image, { name: "Linen.png" })
        await describeImage(image, texts)
        await describeImage(image, {})
        await describeImage(image, { translations: { "fr-FR": "" } })
        await expect(
          failingSaveWorkflow(getContainer()).run({
            input: { id: image, alt: "New" },
          })
        ).rejects.toMatchObject({ message: "A later step" })
        const unused = await addImage("wool")
        await storefrontStudioDeleteImageWorkflow(getContainer()).run({
          input: { id: unused },
        })

        expect(await newEvents()).toEqual([])
      })

      it("has no pages for an image that no live page uses", async () => {
        const image = await addImage("linen")
        const page = (slug: string) => ({ ...about({ image }), slug })
        await create(page("draft"))
        const { id: offline } = await createLive(page("offline"))
        await storefrontStudioUnpublishEntryWorkflow(getContainer()).run({
          input: { id: offline },
        })
        // Only in an earlier version, and in the draft.
        const { id: earlier } = await createLive(page("earlier"))
        await save(earlier, 1, { title: "Earlier", slug: "earlier" })
        await publish(earlier, 2)
        await save(earlier, 2, page("earlier"))

        await describeImage(image, { alt: "Linen" })

        expect(await newEvents()).toEqual([{ id: image, entries: [] }])
      })

      it("has every live page that uses it, with the live addresses", async () => {
        const image = await addImage("linen")
        const other = await addImage("wool")
        const first = await createLive({
          title: "First",
          slug: "first",
          fields: { seo_image: image },
          translations: {
            "fr-FR": { slug: "premier", is_enabled: false },
            "de-DE": { slug: "erste" },
          },
        })
        // Only in German, and gone from the draft, which has a new address.
        const second = await createLive(about({ image: other }, { image }))
        await save(second.id, 1, { title: "Second", slug: "second" })
        await createLive({ ...about({ image: other }), slug: "third" })

        await describeImage(image, { alt: "Linen" })

        const [{ id, entries }, ...others] = await newEvents()
        expect(others).toEqual([])
        expect(id).toBe(image)
        const bySlug = [...entries].sort((a: Row, b: Row) =>
          a.slug.localeCompare(b.slug)
        )
        expect(bySlug).toEqual([
          {
            id: second.id,
            type: "page",
            product_id: null,
            collection_id: null,
            category_id: null,
            slug: "about",
            locales: [],
          },
          {
            id: first.id,
            type: "page",
            product_id: null,
            collection_id: null,
            category_id: null,
            slug: "first",
            locales: [
              { locale: "de-DE", slug: "erste" },
              { locale: "fr-FR", slug: "premier" },
            ],
          },
        ])
      })
    })
  },
})
