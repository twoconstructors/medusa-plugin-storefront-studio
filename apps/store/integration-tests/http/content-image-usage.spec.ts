import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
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
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const IMAGES = "/admin/content/images"

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-image-usage",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingCreateWorkflow = createWorkflow(
  "failing-usage-create",
  function (input: { type: string; content: unknown; user_id: string | null }) {
    const created = storefrontStudioCreateEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(created)
  }
)

const failingSaveWorkflow = createWorkflow(
  "failing-usage-save",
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

const failingPublishWorkflow = createWorkflow(
  "failing-usage-publish",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

const failingUnpublishWorkflow = createWorkflow(
  "failing-usage-unpublish",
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

    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    /** The answer to a request, also when it is an error. */
    const get = async (path: string, params: object = {}) =>
      await api
        .get(path, { ...admin, params })
        .catch(({ response }) => response)
    const post = async (path: string, body: object = {}) =>
      await api.post(path, body, admin).catch(({ response }) => response)
    const remove = async (path: string) =>
      await api.delete(path, admin).catch(({ response }) => response)
    /** The answer to a request that has to succeed. */
    const ok = async (request: Promise<any>): Promise<Row> => {
      const { status, data } = await request
      expect({ status, data }).toMatchObject({ status: 200 })
      return data
    }

    /** Adds an image without a file: this is not about files. */
    const addImage = async (name = "photo.png") => {
      const { id } = await service().createImage({
        id: `sfimage_${name}`,
        file_id: `file_${name}`,
        url: `https://files.example.com/${name}`,
        name,
        type: "image/png",
        size: 70,
        width: 1,
        height: 1,
        created_by: null,
      })
      return id
    }
    const deleteImage = async (id: string) => await remove(`${IMAGES}/${id}`)
    const readImage = async (id: string) =>
      (await ok(get(`${IMAGES}/${id}`))).image

    const hero = (image = "", block: object = {}) => ({
      type: "hero",
      fields: { heading: "Hello", image },
      ...block,
    })
    const german = (seo_image: string) => ({
      "de-DE": { fields: { seo_image: { value: seo_image } } },
    })

    /** With the warnings of the answer. */
    const create = async (content: object = {}) =>
      (await ok(
        post(ENTRIES, { type: "page", title: "About", slug: "about", ...content })
      )) as { entry: Row; warnings: Row[] }
    /** Changes the current draft, whichever revision it has. */
    const save = async (id: string, content: object = {}) => {
      const { revision, title, slug } = (await ok(get(`${ENTRIES}/${id}`)))
        .entry.draft
      return (await ok(
        post(`${ENTRIES}/${id}`, { revision, title, slug, ...content })
      )) as { entry: Row; warnings: Row[] }
    }
    const tryToPublish = async (id: string) => {
      const { revision } = (await ok(get(`${ENTRIES}/${id}`))).entry.draft
      return await post(`${ENTRIES}/${id}/publish`, { revision })
    }
    const publish = async (id: string) =>
      (await ok(tryToPublish(id))).entry as Row
    const unpublish = async (id: string) =>
      await ok(post(`${ENTRIES}/${id}/unpublish`))
    const restore = async (id: string, number: number) => {
      const { revision } = (await ok(get(`${ENTRIES}/${id}`))).entry.draft
      return (await ok(
        post(`${ENTRIES}/${id}/versions/${number}/restore`, { revision })
      )) as { entry: Row; warnings: Row[] }
    }

    /** The titles of the entries that use an image, and of the others. */
    const useOf = async (id: string) => {
      const { usage_count, used_in, earlier_versions } = await readImage(id)
      expect(usage_count).toBe(used_in.length)
      return {
        used: used_in.map(({ title }: Row) => title),
        earlier: earlier_versions.map(({ title, count }: Row) => [title, count]),
      }
    }
    const NOWHERE = { used: [], earlier: [] }

    /** The rows of the table, by image, entry and version. */
    const rows = async (): Promise<Row[]> =>
      (
        await dbConnection.raw(
          `select image_id, entry_id, version_id
           from storefront_studio_image_usage
           order by image_id, entry_id, version_id`
        )
      ).rows

    const codes = (errors: Row[]) =>
      errors.map(({ path, code }) => [path, code]).sort()

    const until = async (isDone: () => boolean | Promise<boolean>) => {
      for (let tries = 0; tries < 200; tries++) {
        if (await isDone()) {
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
      throw new Error("It did not happen")
    }
    /** Waits until this many requests wait for a lock in the database. */
    const untilWaiting = async (count: number) =>
      await until(async () => {
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        return rows[0].count === count
      })

    /**
     * Stops the next change of an image when it has the lock on the image, and
     * is about to read its translations. `reached` tells when that is.
     */
    const pauseImageChange = () => {
      const list = medusa().listTranslations.bind(medusa())
      let reach = () => {}
      let go = () => {}
      const reached = new Promise<void>((resolve) => (reach = resolve))
      const gone = new Promise<void>((resolve) => (go = resolve))
      const spy = jest
        .spyOn(medusa(), "listTranslations")
        .mockImplementation(async (...args: any[]) => {
          spy.mockRestore()
          reach()
          await gone
          return await (list as any)(...args)
        })
      return { reached, go }
    }

    beforeEach(async () => {
      meanwhile = async () => undefined
      const container = getContainer()
      jest
        .spyOn(container.resolve(Modules.FILE), "deleteFiles")
        .mockResolvedValue(undefined)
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
        supported_locales: ["de-DE", "en-US"].map((locale_code) => ({
          locale_code,
        })),
      })
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    describe("where an image is used", () => {
      it("is found in a field, in a block and in a translation of either", async () => {
        const image = await addImage()
        const block = (de: string) =>
          hero("", { translations: { "de-DE": { image: { value: de } } } })

        for (const content of [
          { fields: { seo_image: image } },
          { translations: german(image) },
          { blocks: [hero(), hero(image)] },
          { blocks: [hero(), block(image)] },
        ]) {
          const { entry, warnings } = await create(content)
          expect(warnings).toEqual([])
          expect(await readImage(image)).toMatchObject({
            usage_count: 1,
            used_in: [{ id: entry.id, type: "page", title: "About" }],
            earlier_versions: [],
          })
          await save(entry.id)
          expect(await useOf(image)).toEqual(NOWHERE)
        }
      })

      it("is not where a translation was made from it, or replaces it", async () => {
        const image = await addImage()
        const other = await addImage("other.png")

        await create({
          translations: {
            "de-DE": {
              fields: {
                seo_image: { value: other, original: image, replaces: image },
              },
            },
          },
        })

        expect(await useOf(image)).toEqual(NOWHERE)
        expect(await useOf(other)).toEqual({ used: ["About"], earlier: [] })
      })

      it("has each page once, by title", async () => {
        const image = await addImage()
        const everywhere = {
          fields: { seo_image: image },
          translations: german(image),
          blocks: [hero(image), hero(image)],
        }
        const { entry } = await create({ title: "bags", ...everywhere })
        expect(await rows()).toHaveLength(1)
        await publish(entry.id)
        await create({ title: "Chairs", slug: "chairs", ...everywhere })
        await create({ title: "Aprons", slug: "aprons", ...everywhere })

        // One for each draft, and one for the published version.
        expect(await rows()).toHaveLength(4)
        expect(await useOf(image)).toEqual({
          used: ["Aprons", "bags", "Chairs"],
          earlier: [],
        })
      })

      it("follows a save, a duplicate and a delete of the page", async () => {
        const image = await addImage()
        const other = await addImage("other.png")
        const { entry } = await create({ blocks: [hero(image)] })
        const before = await rows()

        // The same images keep their rows.
        await save(entry.id, { title: "About us", blocks: [hero(image)] })
        expect(await rows()).toEqual(before)
        expect(await useOf(image)).toEqual({ used: ["About us"], earlier: [] })
        const { entry: copy } = await ok(
          post(`${ENTRIES}/${entry.id}/duplicate`)
        )
        expect(await useOf(image)).toEqual({
          used: ["About us", "About us (copy)"],
          earlier: [],
        })
        await save(entry.id, { blocks: [hero(other)] })
        expect(await useOf(image)).toEqual({
          used: ["About us (copy)"],
          earlier: [],
        })
        expect(await useOf(other)).toEqual({ used: ["About us"], earlier: [] })

        await publish(entry.id)
        for (const { id } of [entry, copy]) {
          await ok(remove(`${ENTRIES}/${id}`))
        }
        expect(await rows()).toEqual([])
        expect(await useOf(other)).toEqual(NOWHERE)
      })

      it("is what is live, also when the draft no longer names it", async () => {
        const image = await addImage()
        const { entry } = await create({ blocks: [hero(image)] })
        await publish(entry.id)
        await publish(entry.id)

        await save(entry.id)
        expect(await useOf(image)).toEqual({ used: ["About"], earlier: [] })

        await publish(entry.id)
        expect(await useOf(image)).toEqual({ used: [], earlier: [["About", 2]] })

        const { warnings } = await restore(entry.id, 1)
        expect(warnings).toEqual([])
        expect(await useOf(image)).toEqual({ used: ["About"], earlier: [] })
      })

      it("is not what was live on a page that is offline", async () => {
        const image = await addImage()
        const { entry } = await create({ blocks: [hero(image)] })
        await publish(entry.id)

        await unpublish(entry.id)
        // The draft still has it.
        expect(await useOf(image)).toEqual({ used: ["About"], earlier: [] })
        await save(entry.id)
        expect(await useOf(image)).toEqual({ used: [], earlier: [["About", 1]] })
      })

      it("is as before when a later step fails", async () => {
        const image = await addImage()
        const other = await addImage("other.png")
        const fail = async (run: Promise<unknown>) =>
          await expect(run).rejects.toMatchObject({ message: "A later step" })
        let between: Row[] = []
        meanwhile = async () => {
          between = await rows()
        }
        const withOther = {
          title: "New",
          slug: "new",
          blocks: [hero(other)],
        }

        await fail(
          failingCreateWorkflow(getContainer()).run({
            input: { type: "page", content: withOther, user_id: null },
          })
        )
        expect(between).toHaveLength(1)
        expect(await rows()).toEqual([])

        const { entry } = await create({ blocks: [hero(image)] })
        await publish(entry.id)
        const before = await rows()
        await fail(
          failingSaveWorkflow(getContainer()).run({
            input: {
              id: entry.id,
              revision: 1,
              content: withOther,
              user_id: null,
            },
          })
        )
        expect(between).toHaveLength(2)
        expect(between).not.toEqual(before)
        expect(await rows()).toEqual(before)

        const { entry: saved } = await save(entry.id, withOther)
        const beforePublish = await rows()
        await fail(
          failingPublishWorkflow(getContainer()).run({
            input: {
              id: entry.id,
              revision: saved.draft.revision,
              user_id: null,
            },
          })
        )
        expect(between).toHaveLength(3)
        expect(await rows()).toEqual(beforePublish)
        expect(await useOf(image)).toEqual({ used: ["New"], earlier: [] })

        await fail(
          failingUnpublishWorkflow(getContainer()).run({
            input: { id: entry.id },
          })
        )
        expect(await rows()).toEqual(beforePublish)
        expect(await useOf(image)).toEqual({ used: ["New"], earlier: [] })
      })

      it("has nothing of an image that was deleted before an undo", async () => {
        const image = await addImage()
        const { entry } = await create({ blocks: [hero(image)] })
        await publish(entry.id)
        await save(entry.id)
        meanwhile = async () => await ok(deleteImage(image))

        await expect(
          failingUnpublishWorkflow(getContainer()).run({
            input: { id: entry.id },
          })
        ).rejects.toMatchObject({ message: "A later step" })

        const { entry: found } = await ok(get(`${ENTRIES}/${entry.id}`))
        expect(found.status).toBe("changed")
        expect(await rows()).toEqual([])
      })

      it("is in the answer to a save of the image too", async () => {
        const image = await addImage()
        const { entry } = await create({ blocks: [hero(image)] })
        const { entry: old } = await create({
          title: "Old",
          slug: "old",
          blocks: [hero(image)],
        })
        await publish(old.id)
        await save(old.id)
        await unpublish(old.id)

        const saved = await ok(post(`${IMAGES}/${image}`, { alt: "Linen" }))

        expect(saved.image).toMatchObject({
          alt: "Linen",
          usage_count: 1,
          used_in: [{ id: entry.id, type: "page", title: "About" }],
          earlier_versions: [
            { id: old.id, type: "page", title: "Old", count: 1 },
          ],
        })
        expect(await readImage(image)).toEqual(saved.image)
      })
    })

    describe("the description of a product", () => {
      const products = () => getContainer().resolve(Modules.PRODUCT)
      /** One with the image in a block, in the draft only. */
      const describeProduct = async (title: string, image: string) => {
        const [product] = await products().createProducts([
          { title, description: "Soft." },
        ])
        const { entry } = await ok(
          post(ENTRIES, { type: "product", product_id: product.id })
        )
        const { saved_at: _at, saved_by: _by, ...draft } = entry.draft
        await ok(
          post(`${ENTRIES}/${entry.id}`, { ...draft, blocks: [hero(image)] })
        )
        return {
          id: entry.id as string,
          product_id: product.id,
          collection_id: null,
          category_id: null,
        }
      }

      it("has the product's title now, in every answer", async () => {
        const image = await addImage()
        const shirt = await describeProduct("shirt", image)
        const cap = await describeProduct("Cap", image)
        const { entry: page } = await create({
          title: "Linen",
          blocks: [hero(image)],
        })
        const old = await describeProduct("Belt", image)
        await publish(old.id)
        await ok(
          post(`${ENTRIES}/${old.id}`, {
            revision: 2,
            fields: (await ok(get(`${ENTRIES}/${old.id}`))).entry.draft.fields,
          })
        )
        await unpublish(old.id)
        await products().updateProducts(cap.product_id, { title: "Beanie" })

        const used_in = [
          { ...cap, type: "product", title: "Beanie", placements: [] },
          {
            id: page.id,
            type: "page",
            product_id: null,
            collection_id: null,
            category_id: null,
            title: "Linen",
            placements: [],
          },
          { ...shirt, type: "product", title: "shirt", placements: [] },
        ]
        const found = await readImage(image)
        expect(found).toMatchObject({ usage_count: 3 })
        expect(found.used_in).toEqual(used_in)
        expect(found.earlier_versions).toEqual([
          { ...old, type: "product", title: "Belt", placements: [], count: 1 },
        ])
        const saved = await ok(post(`${IMAGES}/${image}`, { alt: "Linen" }))
        expect(saved.image).toEqual({ ...found, alt: "Linen" })
        const { status, data } = await deleteImage(image)
        expect({ status, code: data.code }).toEqual({
          status: 400,
          code: "image_in_use",
        })
        expect(data.used_in).toEqual(used_in)
      })

      it("has no title when Medusa's products cannot be read", async () => {
        const image = await addImage()
        const shirt = await describeProduct("Shirt", image)
        const used_in = [
          { ...shirt, type: "product", title: "", placements: [] },
        ]
        jest
          .spyOn(products(), "listProducts")
          .mockRejectedValue(new Error("Medusa is down"))

        const saved = await ok(post(`${IMAGES}/${image}`, { alt: "Linen" }))
        expect(saved.image).toMatchObject({ alt: "Linen", used_in })
        expect(await readImage(image)).toEqual(saved.image)
        const { status, data } = await deleteImage(image)
        expect({ status, code: data.code }).toEqual({
          status: 400,
          code: "image_in_use",
        })
        expect(data.used_in).toEqual(used_in)
      })

      it("has no title when the product is gone", async () => {
        const image = await addImage()
        const shirt = await describeProduct("Shirt", image)
        await create({ blocks: [hero(image)] })
        // Without the event that would delete the description too.
        await products().softDeleteProducts([shirt.product_id])

        const { usage_count, used_in } = await readImage(image)

        expect(usage_count).toBe(2)
        expect(used_in).toMatchObject([
          { ...shirt, type: "product", title: "" },
          { type: "page", title: "About" },
        ])
        const { status, data } = await deleteImage(image)
        expect(status).toBe(400)
        expect(data.used_in).toEqual(used_in)
      })
    })

    it("lists how many use each image, and finds those that are used", async () => {
      const [draft, live, earlier, never] = [
        await addImage("draft.png"),
        await addImage("live.png"),
        await addImage("earlier.png"),
        await addImage("never.png"),
      ]
      const { entry } = await create({ blocks: [hero(earlier)] })
      await publish(entry.id)
      await save(entry.id, { blocks: [hero(live)] })
      await publish(entry.id)
      await save(entry.id, { blocks: [hero(draft)] })
      await create({ title: "Other", blocks: [hero(draft)] })

      const list = async (params: object = {}) => {
        const { images, count } = await ok(
          get(IMAGES, { order: "name", ...params })
        )
        for (const image of images) {
          expect(image).not.toHaveProperty("used_in")
          expect(image).not.toHaveProperty("earlier_versions")
        }
        return [count, images.map((row: Row) => [row.id, row.usage_count])]
      }

      const used = [
        [draft, 2],
        [live, 1],
      ]
      const unused = [
        [earlier, 0],
        [never, 0],
      ]
      expect(await list()).toEqual([
        4,
        [used[0], unused[0], used[1], unused[1]],
      ])
      expect(await list({ is_used: true })).toEqual([2, used])
      expect(await list({ is_used: false })).toEqual([2, unused])
      expect(await list({ is_used: false, q: "never" })).toEqual([
        1,
        [unused[1]],
      ])
      expect(await list({ is_used: true, limit: 1, offset: 1 })).toEqual([
        2,
        [used[1]],
      ])
      for (const is_used of ["yes", "", ["true", "false"]]) {
        expect((await get(IMAGES, { is_used })).status).toBe(400)
      }
    })

    describe("deleting an image", () => {
      it("is refused while a draft or a live page uses it", async () => {
        const image = await addImage()
        await ok(
          post(`${IMAGES}/${image}`, { translations: { "de-DE": "Leinen" } })
        )
        const { entry } = await create({ blocks: [hero(image)] })
        const { entry: live } = await create({
          title: "Live",
          slug: "live",
          translations: german(image),
        })
        await publish(live.id)
        await save(live.id)
        const { placement } = await ok(
          post("/admin/content/placements", {
            role: "homepage",
            sales_channel_id: null,
            entry_id: live.id,
          })
        )
        const before = await readImage(image)

        const { status, data } = await deleteImage(image)

        expect(status).toBe(400)
        expect(data).toEqual({
          type: "not_allowed",
          code: "image_in_use",
          message: expect.any(String),
          used_in: [
            {
              id: entry.id,
              type: "page",
              product_id: null,
              collection_id: null,
              category_id: null,
              title: "About",
              placements: [],
            },
            {
              id: live.id,
              type: "page",
              product_id: null,
              collection_id: null,
              category_id: null,
              title: "Live",
              placements: [
                { id: placement.id, role: "homepage", sales_channel_id: null },
              ],
            },
          ],
        })
        expect(await readImage(image)).toEqual(before)
        expect(before.translations).toEqual({ "de-DE": "Leinen" })
      })

      it("succeeds when only earlier versions name it", async () => {
        const image = await addImage()
        const { entry } = await create({ blocks: [hero(image)] })
        await publish(entry.id)
        await save(entry.id)
        await publish(entry.id)

        await ok(deleteImage(image))

        expect((await get(`${IMAGES}/${image}`)).status).toBe(404)
        expect(await rows()).toEqual([])
        const { version } = await ok(get(`${ENTRIES}/${entry.id}/versions/1`))
        expect(version.blocks[0].fields.image).toBe(image)
      })
    })

    describe("an image that does not exist", () => {
      it("stays in a restored version, but cannot be published", async () => {
        const image = await addImage()
        const { entry } = await create({
          fields: { seo_image: image },
          translations: german(image),
          blocks: [
            hero(image, { translations: { "de-DE": { image: { value: image } } } }),
          ],
        })
        await publish(entry.id)
        await save(entry.id)
        await publish(entry.id)
        await ok(deleteImage(image))

        const { entry: restored, warnings } = await restore(entry.id, 1)

        const [block] = restored.draft.blocks
        const missing = [
          [`blocks.${block.id}.fields.image`, "unknown_image"],
          [`blocks.${block.id}.translations.de-DE.image`, "unknown_image"],
          ["fields.seo_image", "unknown_image"],
          ["translations.de-DE.fields.seo_image", "unknown_image"],
        ]
        expect(block.fields.image).toBe(image)
        expect(codes(warnings)).toEqual(missing)
        const refused = await tryToPublish(entry.id)
        expect(refused.status).toBe(400)
        expect(refused.data.code).toBe("invalid_content")
        expect(codes(refused.data.errors)).toEqual(missing)
        expect((await get(`${ENTRIES}/${entry.id}/versions`)).data.count).toBe(2)

        const other = await addImage("other.png")
        const replaced = await save(entry.id, {
          fields: { seo_image: other },
          translations: german(other),
          blocks: [
            {
              ...block,
              fields: { ...block.fields, image: other },
              translations: {},
            },
          ],
        })
        expect(replaced.warnings).toEqual([])
        await publish(entry.id)
        expect(await useOf(other)).toEqual({ used: ["About"], earlier: [] })
      })

      it("is refused with everything else that is wrong", async () => {
        const { entry, warnings } = await create({
          slug: "",
          blocks: [hero("sfimage_nope", { fields: { image: "sfimage_nope" } })],
        })
        const path = `blocks.${entry.draft.blocks[0].id}.fields`

        expect(warnings).toEqual([
          {
            path: `${path}.image`,
            code: "unknown_image",
            message: expect.any(String),
          },
        ])
        expect(codes((await tryToPublish(entry.id)).data.errors)).toEqual([
          [`${path}.heading`, "required"],
          [`${path}.image`, "unknown_image"],
          ["slug", "required"],
        ])
      })

      it("only warns in a language that no editor can choose", async () => {
        const missing = { image: { value: "sfimage_nope" } }
        const { entry, warnings } = await create({
          translations: {
            "lv-LV": { fields: { seo_image: missing.image } },
          },
          blocks: [
            hero("", { translations: { "lv-LV": missing, "en-US": missing } }),
          ],
        })
        const path = `blocks.${entry.draft.blocks[0].id}.translations`

        expect(
          codes(warnings).filter(([, code]) => code === "unknown_image")
        ).toEqual([
          [`${path}.en-US.image`, "unknown_image"],
          [`${path}.lv-LV.image`, "unknown_image"],
          ["translations.lv-LV.fields.seo_image", "unknown_image"],
        ])
        await publish(entry.id)

        const saved = await save(entry.id, {
          blocks: [
            hero("", { translations: { "lv-LV": missing, "de-DE": missing } }),
          ],
        })
        const [{ id }] = saved.entry.draft.blocks
        expect(codes((await tryToPublish(entry.id)).data.errors)).toEqual([
          [`blocks.${id}.translations.de-DE.image`, "unknown_image"],
        ])
      })

      it("can have any text for an id, however many there are", async () => {
        const blocks = [
          hero("a".repeat(10_000)),
          ...Array.from({ length: 5_000 }, (_, index) => hero(`${index}`)),
        ]

        const { warnings } = await create({ blocks })

        expect(warnings).toHaveLength(5_001)
        expect(await rows()).toEqual([])
      })
    })

    describe("a delete at the same moment", () => {
      /** Each starts to use the image. */
      const writes: [string, (image: string) => Promise<() => Promise<Row>>][] =
        [
          [
            "a save",
            async (image) => {
              const { entry } = await create()
              return async () => await save(entry.id, { blocks: [hero(image)] })
            },
          ],
          [
            "a new page",
            async (image) => async () => await create({ blocks: [hero(image)] }),
          ],
          [
            "a restored version",
            async (image) => {
              const { entry } = await create({ blocks: [hero(image)] })
              await publish(entry.id)
              await save(entry.id)
              await publish(entry.id)
              return async () => await restore(entry.id, 1)
            },
          ],
        ]

      it.each(writes)(
        "that is first makes %s wait and then warn",
        async (_, prepare) => {
          const image = await addImage()
          const write = await prepare(image)
          const { reached, go } = pauseImageChange()

          const deleting = deleteImage(image)
          await reached
          const writing = write()
          await untilWaiting(1)
          go()

          await ok(deleting)
          const { entry, warnings } = await writing
          const [{ id, fields }] = entry.draft.blocks
          expect(fields.image).toBe(image)
          expect(codes(warnings)).toEqual([
            [`blocks.${id}.fields.image`, "unknown_image"],
          ])
          expect(await rows()).toEqual([])
          expect((await tryToPublish(entry.id)).status).toBe(400)
        }
      )

      it("that is second waits for the save and is refused", async () => {
        const image = await addImage()
        const { entry } = await create()
        // The save locks the image first, and then waits for the draft.
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select id from storefront_studio_entry_version for update"
        )

        const saving = save(entry.id, { blocks: [hero(image)] })
        await untilWaiting(1)
        const deleting = deleteImage(image)
        await untilWaiting(2)
        await holder.commit()

        expect((await saving).warnings).toEqual([])
        const { status, data } = await deleting
        expect(status).toBe(400)
        expect(data).toMatchObject({
          code: "image_in_use",
          used_in: [{ id: entry.id }],
        })
        expect(await useOf(image)).toEqual({ used: ["About"], earlier: [] })
      })

      it("ends also with more saves than there are connections", async () => {
        const image = await addImage()
        const { reached, go } = pauseImageChange()

        const deleting = deleteImage(image)
        await reached
        const saving = Promise.all(
          Array.from({ length: 25 }, async (_, index) =>
            create({ slug: `page-${index}`, blocks: [hero(image)] })
          )
        )
        // The delete has one of the three turns. The others wait for theirs, without
        // a connection.
        await untilWaiting(2)
        go()

        await ok(deleting)
        for (const { warnings } of await saving) {
          expect(warnings).toMatchObject([{ code: "unknown_image" }])
        }
        expect(await rows()).toEqual([])
      })
    })

    it("a page can be saved while an alt text of its image is saved", async () => {
      const image = await addImage()
      const { entry } = await create()
      const { reached, go } = pauseImageChange()

      const describing = post(`${IMAGES}/${image}`, {
        alt: "Linen",
        translations: { "de-DE": "Leinen" },
      })
      await reached
      await save(entry.id, { blocks: [hero(image)] })
      await publish(entry.id)
      go()

      await ok(describing)
      expect(await readImage(image)).toMatchObject({
        alt: "Linen",
        translations: { "de-DE": "Leinen" },
        usage_count: 1,
      })
    })
  },
})
