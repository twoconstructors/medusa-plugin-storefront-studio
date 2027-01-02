/** A message through a contact form, from the visitor to the table. */
import { inspect } from "node:util"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  linkProductsToSalesChannelWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  FormEvents,
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioDeleteEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
  storefrontStudioSetPlacementWorkflow,
  storefrontStudioSubmitFormWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
  type SubmitFormWorkflowInput,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const DE = "de-DE"
const FR = "fr-FR"

const ILZE = {
  name: "Ilze Kalniņa",
  email: "ilze@example.com",
  message: "Do you still make the striped cushion?\n\nIn blue?",
}

const NOT_LIVE = {
  status: 404,
  data: {
    type: "not_found",
    message: "There is no published content at this address.",
  },
}

const failStep = createStep(
  "test-fail-form",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingSubmitWorkflow = createWorkflow(
  "failing-submit-form",
  function (input: SubmitFormWorkflowInput) {
    const sent = storefrontStudioSubmitFormWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(sent)
  }
)

/** What the hook was given, and what it does. */
const checkedByStore = jest.fn<Promise<void>, [unknown]>()
storefrontStudioSubmitFormWorkflow.hooks.validate(async (input) => {
  await checkedByStore(input)
})

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Storefront = { headers: Record<string, string> }
    /** The ids of two sales channels. */
    let webshop: string
    let outlet: string
    /** Its key has the webshop only. */
    let storefront: Storefront
    /** Its key has both. */
    let several: Storefront
    /** The data of each event that a message was sent. */
    let events: Row[]
    /** What the server has logged, on any level. */
    let logged: string[]

    const form = (others: object = {}) => ({
      type: "contact_form",
      fields: { heading: "Write to us", success_message: "Thank you." },
      ...others,
    })
    const create = async (content: object = {}): Promise<Row> => {
      const { result } = await storefrontStudioCreateEntryWorkflow(
        getContainer()
      ).run({
        input: {
          type: "page",
          content: {
            title: "Contact us",
            slug: "contact",
            blocks: [form()],
            ...content,
          },
          user_id: null,
        },
      })
      return result.entry
    }
    const save = async (id: string, revision: number, content: object) =>
      await storefrontStudioSaveDraftWorkflow(getContainer()).run({
        input: { id, revision, content, user_id: null },
      })
    const publish = async (id: string, revision = 1) =>
      await storefrontStudioPublishEntryWorkflow(getContainer()).run({
        input: { id, revision, user_id: null },
      })
    /** A page that is live, and the path of its first form. */
    const createLive = async (content?: object) => {
      const { id, draft } = await create(content)
      await publish(id)
      const [block] = draft.blocks
      return { id, block, path: `${id}/${block.id}` }
    }

    /** The answer, also when it is an error. `path` can have a query. */
    const send = async (
      path: string,
      body: unknown = ILZE,
      from = storefront
    ): Promise<{ status: number; data: Row }> => {
      const { status, data } = await api
        .post(`/store/content/forms/${path}`, body, from)
        .catch(({ response }) => response)
      return { status, data }
    }
    const sent = { status: 200, data: { success: true } }
    const messages = async (): Promise<Row[]> =>
      (
        await dbConnection.raw(
          "select * from storefront_studio_form_submission order by created_at, id"
        )
      ).rows

    const createStorefront = async (
      channelIds: string[]
    ): Promise<Storefront> => {
      const container = getContainer()
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: channelIds },
      })
      return { headers: { "x-publishable-api-key": keys[0].token } }
    }

    const listener = async ({ data }: { data: unknown }) => {
      events.push(data as Row)
    }

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      ;[webshop, outlet] = ["Webshop", "Outlet"].map(
        (name) => channels.find((channel) => channel.name === name)!.id
      )
      storefront = await createStorefront([webshop])
      several = await createStorefront([webshop, outlet])

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: ["en-US", DE, FR].map((locale_code) => ({
          locale_code,
        })),
      })

      checkedByStore.mockReset().mockResolvedValue(undefined)
      events = []
      container
        .resolve(Modules.EVENT_BUS)
        .subscribe(FormEvents.SUBMITTED, listener, {
          subscriberId: "test-form-events",
        })
      logged = []
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
      for (const level of ["debug", "info", "warn", "error"] as const) {
        jest.spyOn(logger, level).mockImplementation((...parts: unknown[]) => {
          // Medusa logs errors as objects.
          logged.push(parts.map((part) => inspect(part)).join(" "))
        })
      }
    })
    afterEach(() => {
      jest.restoreAllMocks()
      getContainer()
        .resolve(Modules.EVENT_BUS)
        .unsubscribe(FormEvents.SUBMITTED, listener, {
          subscriberId: "test-form-events",
        })
    })

    /** Waits for the event of a message. */
    const until = async (isDone: () => boolean) => {
      for (let tries = 0; !isDone() && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      expect(isDone()).toBe(true)
    }

    it("is stored with where it came from, and announced without its texts", async () => {
      const { id, block, path } = await createLive()

      expect(await send(path)).toEqual(sent)

      const [message, ...others] = await messages()
      expect(others).toEqual([])
      expect(message).toEqual({
        ...ILZE,
        id: expect.stringMatching(/^sfmessage_/),
        entry_id: id,
        entry_type: "page",
        entry_title: "Contact us",
        block_id: block.id,
        locale: null,
        sales_channel_id: webshop,
        created_at: expect.any(Date),
        updated_at: expect.any(Date),
        deleted_at: null,
      })
      await until(() => events.length > 0)
      expect(events).toEqual([
        {
          id: message.id,
          entry_id: id,
          entry_type: "page",
          block_id: block.id,
          locale: null,
          sales_channel_id: webshop,
        },
      ])
      expect(logged.join("\n")).not.toMatch(/ilze|cushion/i)
    })

    it("names every field that is wrong, and stores nothing", async () => {
      const { path } = await createLive()

      const { status, data } = await send(path, {
        email: "ilze",
        message: "m".repeat(5001),
        phone: "+371",
      })

      expect(status).toBe(400)
      expect(data).toEqual({
        type: "invalid_data",
        code: "invalid_form",
        message: "Some fields are not filled in as they have to be.",
        errors: [
          { path: "phone", code: "unknown_field", message: expect.any(String) },
          { path: "name", code: "required", message: expect.any(String) },
          {
            path: "email",
            code: "invalid_email",
            message: expect.any(String),
          },
          { path: "message", code: "too_long", message: expect.any(String) },
        ],
      })
      expect(await messages()).toEqual([])
      expect(events).toEqual([])
    })

    it.each([["a list", []], ["nothing", null]])(
      "refuses %s as a message",
      async (_name, body) => {
        const { path } = await createLive()
        const { status, data } = await send(path, body)
        expect([status, data.code]).toEqual([400, "invalid_form"])
      }
    )

    it("is refused when it is nested too deeply, without an error in the log", async () => {
      const { path } = await createLive()
      const levels = 40_000
      const json = `{"name":${"[".repeat(levels)}${"]".repeat(levels)}}`

      const { status, data } = await send(path, json, {
        headers: { ...storefront.headers, "content-type": "application/json" },
      })

      expect([status, data.message]).toEqual([
        400,
        "The body is nested too deeply.",
      ])
      expect(await messages()).toEqual([])
      expect(logged.join("\n")).not.toContain("RangeError")
    })

    it("drops what the trap caught, with the answer of a real one", async () => {
      const { block, path } = await createLive()

      const website = "https://spam.example.com"
      expect(await send(path, { ...ILZE, website })).toEqual(sent)
      // Nobody is told what else is wrong either.
      expect(await send(path, { website: true })).toEqual(sent)

      expect(await messages()).toEqual([])
      const lines = logged.filter((line) => line.includes("trap"))
      expect(lines).toHaveLength(2)
      expect(lines[0]).toContain(block.id)
      expect(logged.join("\n")).not.toMatch(/ilze|cushion|spam\.example/i)

      // One that people left empty is a message.
      expect(await send(path, { ...ILZE, website: "" })).toEqual(sent)
      expect(await messages()).toHaveLength(1)
      await until(() => events.length > 0)
      expect(events).toHaveLength(1)
    })

    it("cannot be sent through a form that nobody can see", async () => {
      // A draft, then a live page, then one that is offline.
      const { id, draft } = await create({ blocks: [form(), form()] })
      const [first, second] = draft.blocks
      expect(await send(`${id}/${first.id}`)).toEqual(NOT_LIVE)
      await publish(id)
      expect(await send(`${id}/${first.id}`)).toEqual(sent)

      await save(id, 1, { title: "Contact us", slug: "contact", blocks: [second] })
      // Until the change is published, it is still there.
      expect(await send(`${id}/${first.id}`)).toEqual(sent)
      await publish(id, 2)
      expect(await send(`${id}/${first.id}`)).toEqual(NOT_LIVE)
      expect(await send(`${id}/${second.id}`)).toEqual(sent)

      await storefrontStudioUnpublishEntryWorkflow(getContainer()).run({
        input: { id },
      })
      expect(await send(`${id}/${second.id}`)).toEqual(NOT_LIVE)
      expect(await messages()).toHaveLength(3)
    })

    it("cannot be sent through anything else", async () => {
      const { id, block, path } = await createLive({
        blocks: [form(), { type: "hero", fields: { heading: "Hi" } }],
      })
      const other = await createLive({ slug: "other" })
      const [{ id: heroId }] = (
        await dbConnection.raw("select id from storefront_studio_hero")
      ).rows

      for (const wrong of [
        `${id}/${heroId}`,
        `${id}/${other.block.id}`,
        `sfentry_none/${block.id}`,
        `%00/${block.id}`,
        `${id}/%00`,
      ]) {
        expect({ wrong, ...(await send(wrong)) }).toEqual({ wrong, ...NOT_LIVE })
      }
      // Not even the trap says otherwise.
      expect(
        await send("sfentry_none/sfcontact_none", { ...ILZE, website: "x" })
      ).toEqual(NOT_LIVE)
      expect(await messages()).toEqual([])
      expect(await send(path)).toEqual(sent)
    })

    it("is for the channels of the page, and says which one it was", async () => {
      const everywhere = await createLive()
      const inOutlet = await createLive({
        slug: "outlet",
        sales_channel_ids: [outlet],
      })

      expect(await send(inOutlet.path)).toEqual(NOT_LIVE)
      expect(await send(inOutlet.path, ILZE, several)).toEqual(sent)
      expect(await send(everywhere.path, ILZE, several)).toEqual(sent)
      const query = `?sales_channel_id=${outlet}`
      expect(await send(everywhere.path + query, ILZE, several)).toEqual(sent)
      expect((await send(everywhere.path + query)).status).toBe(400)

      expect(
        (await messages()).map(({ sales_channel_id }) => sales_channel_id)
      ).toEqual([
        // The only one that has the page, one of two, and the one that is named.
        outlet,
        null,
        outlet,
      ])
    })

    it("has the language that the form was shown in", async () => {
      const { id, draft } = await create({
        translations: { [FR]: { is_enabled: false } },
        blocks: [form({ locales: ["original"] }), form({ locales: [DE] })],
      })
      await publish(id)
      const [original, german] = draft.blocks.map(
        (block: Row) => `${id}/${block.id}`
      )

      expect(await send(original)).toEqual(sent)
      expect(await send(`${german}?locale=${DE}`)).toEqual(sent)
      expect(
        await send(german, ILZE, {
          headers: { ...storefront.headers, "x-medusa-locale": DE },
        })
      ).toEqual(sent)
      // One that the store does not have means the original.
      expect(await send(`${original}?locale=it-IT`)).toEqual(sent)

      expect(await send(german)).toEqual(NOT_LIVE)
      expect(await send(`${original}?locale=${DE}`)).toEqual(NOT_LIVE)
      // The page is off there.
      expect(await send(`${original}?locale=${FR}`)).toEqual(NOT_LIVE)

      expect((await messages()).map(({ locale }) => locale)).toEqual([
        null,
        DE,
        DE,
        null,
      ])
    })

    it("can be sent from a homepage that is off in the language", async () => {
      const { id, path } = await createLive({
        translations: { [FR]: { is_enabled: false } },
      })
      expect(await send(`${path}?locale=${FR}`)).toEqual(NOT_LIVE)
      await storefrontStudioSetPlacementWorkflow(getContainer()).run({
        input: { role: "homepage", sales_channel_id: null, entry_id: id },
      })

      // Which shows it in the original there.
      expect(await send(`${path}?locale=${FR}`)).toEqual(sent)
      expect(await messages()).toMatchObject([{ entry_id: id, locale: null }])
    })

    it("can be sent from a product's description, while the product is there", async () => {
      const products = getContainer().resolve(Modules.PRODUCT)
      const [{ id: product_id }] = await products.createProducts([
        { title: "Linen shirt", status: ProductStatus.PUBLISHED },
      ])
      const {
        result: { entry },
      } = await storefrontStudioCreateEntryWorkflow(getContainer()).run({
        input: { type: "product", product_id, user_id: null },
      })
      await save(entry.id, 1, {
        fields: {
          description: JSON.stringify({
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Soft." }] },
            ],
          }),
        },
        blocks: [form()],
      })
      const {
        result: { entry: live },
      } = await storefrontStudioPublishEntryWorkflow(getContainer()).run({
        input: { id: entry.id, revision: 2, user_id: null },
      })
      const path = `${entry.id}/${live.draft.blocks[0].id}`

      expect(await send(path)).toEqual(NOT_LIVE)
      await linkProductsToSalesChannelWorkflow(getContainer()).run({
        input: { id: webshop, add: [product_id] },
      })
      expect(await send(path)).toEqual(sent)
      expect(await send(path, ILZE, several)).toEqual(sent)
      await products.updateProducts(product_id, { status: ProductStatus.DRAFT })
      expect(await send(path)).toEqual(NOT_LIVE)

      const expected = {
        entry_type: "product",
        entry_title: "Linen shirt",
        sales_channel_id: webshop,
      }
      expect(await messages()).toMatchObject([expected, expected])
    })

    describe("a store's own check", () => {
      it("gets the message and what came beside it, which is not stored", async () => {
        const { id, block, path } = await createLive()
        const additional_data = { captcha: "token-123" }

        expect(await send(path, { ...ILZE, additional_data })).toEqual(sent)
        expect(await send(path)).toEqual(sent)

        expect(checkedByStore.mock.calls).toMatchObject([
          [
            {
              place: { entry_id: id, block_id: block.id },
              fields: ILZE,
              additional_data,
            },
          ],
          [{ fields: ILZE }],
        ])
        const stored = await messages()
        expect(stored).toHaveLength(2)
        await until(() => events.length > 1)
        expect(JSON.stringify([stored, events, logged])).not.toContain(
          "token-123"
        )
      })

      it("is given only what the store's middlewares allow", async () => {
        const { path } = await createLive()
        expect(
          await send(path, { ...ILZE, additional_data: { captcha: 5 } })
        ).toEqual({
          status: 400,
          data: {
            type: "invalid_data",
            message: expect.stringContaining("additional_data.captcha"),
          },
        })
        expect(checkedByStore).not.toHaveBeenCalled()
      })

      it("refuses a message with words of its own, and nothing is stored", async () => {
        const { path } = await createLive()
        checkedByStore.mockRejectedValue(
          new MedusaError(
            MedusaError.Types.NOT_ALLOWED,
            "The captcha is not solved."
          )
        )

        expect(await send(path)).toEqual({
          status: 400,
          data: { type: "not_allowed", message: "The captcha is not solved." },
        })
        expect(await messages()).toEqual([])
        expect(events).toEqual([])
      })

      it("is not asked about the trap or about wrong fields", async () => {
        const { path } = await createLive()
        checkedByStore.mockRejectedValue(new Error("Never called"))

        expect(
          await send(path, { ...ILZE, website: "x", additional_data: 5 })
        ).toEqual(sent)
        expect((await send(path, {})).data.code).toBe("invalid_form")
        expect((await send(path, { ...ILZE, additional_data: 5 })).status).toBe(
          400
        )
        expect(checkedByStore).not.toHaveBeenCalled()
        expect(await messages()).toEqual([])
      })
    })

    describe("the limit of a form", () => {
      const TOO_MANY = {
        status: 429,
        data: {
          type: "not_allowed",
          code: "too_many_messages",
          message: "This form has received too many messages. Try again later.",
        },
      }
      /** Messages that the form has received before, this long ago. */
      const receive = async (count: number, blockId: string, ago: string) =>
        await dbConnection.raw(
          `insert into storefront_studio_form_submission
             (id, entry_id, entry_type, block_id, name, email, message, created_at)
           select 'sfmessage_' || gen_random_uuid(), 'sfentry_x', 'page', ?,
             'A', 'a@example.com', 'Hi', now() - ?::interval
           from generate_series(1, ?)`,
          [blockId, ago, count]
        )
      const setMaxPerHour = (maxPerHour: number) => {
        const service = getContainer().resolve<any>("storefrontStudio")
        jest.replaceProperty(service, "options_", {
          ...service.options_,
          forms: { ...service.options_.forms, maxPerHour },
        })
      }

      it("is 60 messages in an hour, for each form on its own", async () => {
        const { block, path } = await createLive()
        const other = await createLive({ slug: "other" })
        await receive(59, block.id, "59 minutes")
        await receive(5, block.id, "61 minutes")

        expect(await send(path)).toEqual(sent)
        expect(await send(path)).toEqual(TOO_MANY)
        expect(await send(other.path)).toEqual(sent)
        // What is wrong with a message, and the trap, are told as before.
        expect((await send(path, {})).status).toBe(400)
        expect(await send(path, { ...ILZE, website: "x" })).toEqual(sent)

        expect(await messages()).toHaveLength(66)
        await until(() => events.length > 1)
        expect(events).toHaveLength(2)
        expect(logged.filter((line) => line.includes("limit"))).toHaveLength(1)
        expect(logged.join("\n")).not.toMatch(/ilze|cushion/i)

        // An admin who deletes one makes room.
        await dbConnection.raw(
          `delete from storefront_studio_form_submission where id in (
             select id from storefront_studio_form_submission
             where block_id = ? and created_at > now() - interval '1 hour' limit 1)`,
          [block.id]
        )
        expect(await send(path)).toEqual(sent)
      })

      it("holds when many messages arrive at once", async () => {
        const { path } = await createLive()
        setMaxPerHour(3)
        const answers = await Promise.all(
          Array.from({ length: 12 }, async () => await send(path))
        )
        expect(
          answers.filter(({ status }) => status === 200)
        ).toHaveLength(3)
        expect(
          answers.filter(({ status }) => status === 429)
        ).toHaveLength(9)
        expect(await messages()).toHaveLength(3)
      })

      it("can be switched off", async () => {
        const { block, path } = await createLive()
        await receive(100, block.id, "1 minute")
        setMaxPerHour(0)
        expect(await send(path)).toEqual(sent)
      })
    })

    it("stays when its page is deleted", async () => {
      const { id, path } = await createLive()
      await send(path)
      const before = await messages()

      await storefrontStudioDeleteEntryWorkflow(getContainer()).run({
        input: { id },
      })

      expect(await send(path)).toEqual(NOT_LIVE)
      expect(await messages()).toEqual(before)
      expect(before).toHaveLength(1)
    })

    it("does not come into the log when the database refuses it", async () => {
      const { path } = await createLive()
      const rename = async (from: string, to: string) =>
        await dbConnection.raw(`alter table "${from}" rename to "${to}"`)
      const table = "storefront_studio_form_submission"
      await rename(table, "form_gone")
      try {
        const { status, data } = await send(path)
        expect(status).toBe(500)
        expect(JSON.stringify(data)).not.toMatch(/ilze|cushion/i)
      } finally {
        await rename("form_gone", table)
      }
      // With the database's own code for a table that is missing.
      expect(logged.join("\n")).toContain("42P01")
      expect(logged.join("\n")).not.toMatch(/ilze|cushion/i)
    })

    it("is not stored when a later step fails", async () => {
      const { id, block } = await createLive()
      await expect(
        failingSubmitWorkflow(getContainer()).run({
          input: {
            place: {
              entry_id: id,
              entry_type: "page",
              entry_title: "Contact us",
              block_id: block.id,
              locale: null,
              sales_channel_id: webshop,
            },
            fields: ILZE,
          },
        })
      ).rejects.toMatchObject({ message: "A later step" })
      expect(await messages()).toEqual([])
      expect(events).toEqual([])
    })
  },
})
