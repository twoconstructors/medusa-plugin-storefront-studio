/** The blocks beside Hero and Rich text, from a save to the Store API. */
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
import { storefrontStudioPublishEntryWorkflow } from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"

const failStep = createStep(
  "test-fail-more-blocks",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-more-blocks",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config

    const post = async (path: string, body: object): Promise<any> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    /** A change that has to succeed. Gives back the entry. */
    const change = async (path: string, body: object): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data.entry
    }
    /** A page with these blocks. */
    const about = (...blocks: object[]) => ({
      type: "page",
      title: "About",
      slug: "about",
      blocks,
    })
    const create = async (...blocks: object[]) =>
      await change("", about(...blocks))
    const save = async (id: string, revision: number, ...blocks: object[]) => {
      const { type: _type, ...content } = about(...blocks)
      return await change(`/${id}`, { revision, ...content })
    }
    const publish = async (id: string, revision = 1) =>
      await change(`/${id}/publish`, { revision })
    /** The path below the block, and the code, of each error of an answer. */
    const problems = ({ status, data }: Row, blockId: string | number) => {
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_content",
      })
      return data.errors.map(
        ({ path, code }: Row) =>
          `${path.replace(`blocks.${blockId}.`, "")} ${code}`
      )
    }
    /** The blocks of the page as a storefront gets them. */
    const visit = async (query = ""): Promise<Row[]> => {
      const { data } = await api.get(
        `/store/content/entries/page/about${query}`,
        storefront
      )
      return data.entry.blocks
    }
    const rows = async (table: string): Promise<Row[]> =>
      (
        await dbConnection.raw(
          `select * from storefront_studio_${table} order by id`
        )
      ).rows

    /** Adds an image without a file: this is not about files. */
    const addImage = async (name: string) => {
      const { id } = await getContainer()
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
      return id
    }
    /** An image of `addImage` as a storefront gets it. */
    const shown = (name: string) => ({
      url: `https://files.example.com/${name}.png`,
      alt: "",
      width: 300,
      height: 200,
    })

    const imageWithText = (fields: object = {}, others: object = {}) => ({
      type: "image_with_text",
      fields: {
        image: "sfimage_loom",
        heading: "Our workshop",
        text: "Two mills\nand a loom",
        ...fields,
      },
      ...others,
    })
    const callToAction = (fields: object = {}, others: object = {}) => ({
      type: "call_to_action",
      fields: {
        heading: "Visit us",
        button_label: "Contact",
        button_link: "/contact",
        ...fields,
      },
      ...others,
    })

    beforeEach(async () => {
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
      await stores.updateStores(id, {
        supported_locales: [{ locale_code: DE }],
      })
      await addImage("loom")
    })

    it("saves both blocks, publishes them and returns them to a storefront", async () => {
      const { id, draft } = await create(
        imageWithText(),
        callToAction({ text: "Open on weekdays", button_link: " /contact " })
      )
      const [first, second] = draft.blocks
      expect(draft.blocks).toEqual([
        {
          id: expect.stringMatching(/^sfimagetext_/),
          type: "image_with_text",
          locales: null,
          fields: {
            image: "sfimage_loom",
            heading: "Our workshop",
            text: "Two mills\nand a loom",
            // As in a new block.
            image_side: "left",
            button_label: "",
            button_link: "",
          },
          translations: {},
        },
        {
          id: expect.stringMatching(/^sfcta_/),
          type: "call_to_action",
          locales: null,
          fields: {
            heading: "Visit us",
            text: "Open on weekdays",
            button_label: "Contact",
            button_link: "/contact",
          },
          translations: {},
        },
      ])
      expect(await rows("image_with_text")).toEqual([])
      expect(await rows("call_to_action")).toEqual([])

      await publish(id)

      const inStore = [
        {
          id: first.id,
          type: "image_with_text",
          fields: {
            image: shown("loom"),
            heading: "Our workshop",
            text: "Two mills\nand a loom",
            image_side: "left",
            button_label: "",
            button_link: null,
          },
        },
        {
          id: second.id,
          type: "call_to_action",
          fields: {
            heading: "Visit us",
            text: "Open on weekdays",
            button_label: "Contact",
            button_link: { url: "/contact" },
          },
        },
      ]
      expect(await visit()).toEqual(inStore)

      // The other side, and the other way round.
      const right = {
        ...first,
        fields: {
          ...first.fields,
          image_side: "right",
          button_label: "About us",
          button_link: "/about",
        },
      }
      await save(id, 1, second, right)
      expect(await visit()).toEqual(inStore)
      await publish(id, 2)
      expect(await visit()).toEqual([
        inStore[1],
        {
          ...inStore[0],
          fields: {
            ...inStore[0].fields,
            image_side: "right",
            button_label: "About us",
            button_link: { url: "/about" },
          },
        },
      ])
      expect(await rows("image_with_text")).toMatchObject([
        { id: first.id, entry_id: id, rank: 1, image_side: "right" },
      ])
    })

    it.each([
      ["image", imageWithText],
      ["heading", imageWithText],
      ["text", imageWithText],
      ["heading", callToAction],
      ["button_label", callToAction],
      ["button_link", callToAction],
    ])("refuses to publish without its %s", async (name, block) => {
      const { id, draft } = await create(block({ [name]: "" }))

      const answer = await post(`/${id}/publish`, { revision: 1 })

      expect(problems(answer, draft.blocks[0].id)).toEqual([
        `fields.${name} required`,
      ])
      expect((await api.get(`${ENTRIES}/${id}`, admin)).data.entry.status).toBe(
        "draft"
      )
    })

    it("reports all that is missing at once, and half a button", async () => {
      const { id, draft } = await create(
        { type: "image_with_text" },
        { type: "call_to_action" },
        imageWithText({ button_label: "About us" })
      )
      const { status, data } = await post(`/${id}/publish`, { revision: 1 })

      expect(status).toBe(400)
      const [first, second, third] = draft.blocks.map(
        (block: Row) => `blocks.${block.id}.fields`
      )
      expect(
        data.errors.map(({ path, code }: Row) => `${path} ${code}`)
      ).toEqual([
        `${first}.image required`,
        `${first}.heading required`,
        `${first}.text required`,
        `${second}.heading required`,
        `${second}.button_label required`,
        `${second}.button_link required`,
        `${third}.button_link incomplete_group`,
      ])
    })

    it.each(["top", "", "Left", 1])(
      "refuses to save %j as the side of the image",
      async (image_side) => {
        const { id } = await create(imageWithText({ image_side: "right" }))

        const answer = await post("", about(imageWithText({ image_side })))
        expect(problems(answer, 0)).toEqual(["fields.image_side invalid_option"])
        expect(answer.data.errors[0].message).toContain("left, right")

        const { type: _type, ...content } = about(imageWithText({ image_side }))
        expect(
          problems(await post(`/${id}`, { revision: 1, ...content }), 0)
        ).toEqual(["fields.image_side invalid_option"])
        const { entry } = (await api.get(`${ENTRIES}/${id}`, admin)).data
        expect(entry.draft).toMatchObject({
          revision: 1,
          blocks: [{ fields: { image_side: "right" } }],
        })
      }
    )

    it("returns the image and the button in a language, on the same side", async () => {
      await addImage("webstuhl")
      const { id } = await create(
        imageWithText(
          { image_side: "right", button_label: "About", button_link: "/about" },
          {
            translations: {
              [DE]: {
                image: { value: "sfimage_webstuhl" },
                button_label: { value: "Über uns" },
                button_link: { value: "/ueber-uns" },
              },
            },
          }
        ),
        callToAction(
          {},
          { translations: { [DE]: { button_label: { value: "Kontakt" } } } }
        )
      )
      await publish(id)

      const [original, call] = await visit()
      expect(original.fields).toMatchObject({
        image: shown("loom"),
        button_label: "About",
        button_link: { url: "/about" },
      })
      const [german, germanCall] = await visit(`?locale=${DE}`)
      expect(german.fields).toEqual({
        image: shown("webstuhl"),
        // Not translated.
        heading: "Our workshop",
        text: "Two mills\nand a loom",
        image_side: "right",
        button_label: "Über uns",
        button_link: { url: "/ueber-uns" },
      })
      expect(germanCall.fields).toEqual({
        ...call.fields,
        button_label: "Kontakt",
      })
    })

    it("refuses another side in a language", async () => {
      const answer = await post(
        "",
        about(
          imageWithText(
            {},
            { translations: { [DE]: { image_side: { value: "right" } } } }
          )
        )
      )
      expect(problems(answer, 0)).toEqual([
        `translations.${DE}.image_side not_translatable`,
      ])
    })

    it("puts the live rows back when a later step of a publish fails", async () => {
      const { id, draft } = await create(
        imageWithText({ image_side: "right" }),
        callToAction(),
        callToAction({ heading: "Write to us" })
      )
      await publish(id)
      const live = async () => ({
        visited: await visit(),
        images: await rows("image_with_text"),
        calls: await rows("call_to_action"),
      })
      const before = await live()
      expect(before.images).toHaveLength(1)
      expect(before.calls).toHaveLength(2)

      // One is changed, one removed, one moved and one new.
      const [image, , last] = draft.blocks
      await save(
        id,
        1,
        last,
        { ...image, fields: { ...image.fields, image_side: "left" } },
        imageWithText({ heading: "New" })
      )
      await expect(
        failingPublishWorkflow(getContainer()).run({
          input: { id, revision: 2, user_id: null },
        })
      ).rejects.toMatchObject({ message: "A later step" })

      const after = await live()
      const withoutTime = ({ updated_at: _time, ...row }: Row) => row
      expect(after.visited).toEqual(before.visited)
      expect(after.images.map(withoutTime)).toEqual(
        before.images.map(withoutTime)
      )
      expect(after.calls.map(withoutTime)).toEqual(before.calls.map(withoutTime))

      // Without the failure, it is what a storefront gets.
      const { entry } = (await api.get(`${ENTRIES}/${id}`, admin)).data
      await publish(id, entry.draft.revision)
      expect(
        (await visit()).map(({ fields }) => [fields.heading, fields.image_side])
      ).toEqual([
        ["Write to us", undefined],
        ["Our workshop", "left"],
        ["New", "left"],
      ])
    })

    it("deletes the rows of a page that goes offline", async () => {
      const { id } = await create(imageWithText(), callToAction())
      await publish(id)
      await change(`/${id}/unpublish`, {})
      expect(await rows("image_with_text")).toEqual([])
      expect(await rows("call_to_action")).toEqual([])
    })
  },
})
