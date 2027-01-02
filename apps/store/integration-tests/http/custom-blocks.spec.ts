/** A store's own blocks, from a draft to the storefront and back. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { asValue } from "@medusajs/framework/awilix"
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
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioUnpublishEntryWorkflow,
} from "medusa-plugin-storefront-studio/workflows"
import type BlocksService from "../../src/modules/blocks/service"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const IMAGES = "/admin/content/images"
const DE = "de-DE"
/** The store's tables, which are also what Medusa calls their translations. */
const TABLES = ["testimonial", "team", "team_member"]

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-custom-blocks",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-custom-blocks",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

const failingUnpublishWorkflow = createWorkflow(
  "failing-unpublish-custom-blocks",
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
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config

    const medusa = () => getContainer().resolve(Modules.TRANSLATION)
    const blocksModule = () => getContainer().resolve<BlocksService>("blocks")

    const post = async (path: string, body: object = {}): Promise<Row> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    /** A change that has to succeed. Gives back the entry. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data.entry
    }
    const get = async (id: string): Promise<Row> =>
      (await api.get(`${ENTRIES}/${id}`, admin)).data.entry

    const PAGE = { title: "About", slug: "about" }
    const create = async (...blocks: object[]) =>
      await change("", { type: "page", ...PAGE, blocks })
    const save = async (id: string, revision: number, ...blocks: object[]) =>
      await change(`/${id}`, { revision, ...PAGE, blocks })
    const publish = async (id: string, revision = 1) =>
      await change(`/${id}/publish`, { revision })
    /** The path and the code of each error of an answer. */
    const problems = ({ status, data }: Row): string[] => {
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_content",
      })
      return data.errors.map(({ path, code }: Row) => `${path} ${code}`)
    }

    const inGerman = (texts: Record<string, string>) => ({
      translations: {
        [DE]: Object.fromEntries(
          Object.entries(texts).map(([name, value]) => [name, { value }])
        ),
      },
    })
    const testimonial = (quote: string, more: Row = {}) => ({
      type: "testimonial",
      ...more,
      fields: { quote, author: "Ben", ...more.fields },
    })
    const member = (name: string, more: Row = {}) => ({
      ...more,
      fields: { name, role: `${name}'s role`, ...more.fields },
    })
    const team = (members: object[], more: Row = {}) => ({
      type: "team",
      ...more,
      fields: { heading: "Our team", members },
    })
    /** The same block with other members. */
    const withMembers = (block: Row, members: object[]) => ({
      ...block,
      fields: { ...block.fields, members },
    })

    /** A page with both blocks, with some of its texts in German. */
    const createBoth = async () => {
      const entry = await create(
        testimonial("Lovely", inGerman({ quote: "Herrlich" })),
        team([member("Anna", inGerman({ role: "Weberin" })), member("Carl")], {
          ...inGerman({ heading: "Unser Team" }),
        })
      )
      const [quote, people] = entry.draft.blocks
      const [anna, carl] = people.fields.members
      return { id: entry.id as string, quote, people, anna, carl }
    }
    /** Another form of that page: added, moved, changed and removed. */
    const saveOther = async ({
      id,
      quote,
      people,
      carl,
    }: Awaited<ReturnType<typeof createBoth>>) =>
      await save(
        id,
        1,
        withMembers(people, [
          member("Dora"),
          { ...carl, fields: { ...carl.fields, role: "Dyer" } },
        ]),
        testimonial("New"),
        { ...quote, fields: { ...quote.fields, quote: "Changed" } }
      )

    /** The page as a storefront gets it. */
    const visit = async (query = ""): Promise<Row> =>
      (await api.get(`/store/content/entries/page/about${query}`, storefront))
        .data.entry
    const rows = async (table: string): Promise<Row[]> =>
      (await dbConnection.raw("select * from ?? order by rank, id", [table]))
        .rows
    /** Every live row of the store, without when it was last written. */
    const everything = async (): Promise<Record<string, Row[]>> =>
      Object.fromEntries(
        await Promise.all(
          TABLES.map(async (table) => [
            table,
            (await rows(table)).map(({ updated_at: _updated, ...row }) => row),
          ])
        )
      )
    const NOTHING = { testimonial: [], team: [], team_member: [] }
    /** The texts that Medusa has for the store's rows. */
    const translations = async (): Promise<string[]> =>
      (
        await dbConnection.raw(
          `select reference, reference_id, translations from translation
           where reference = any(?) order by reference, reference_id`,
          [TABLES]
        )
      ).rows.flatMap(({ reference, reference_id, translations }: Row) =>
        Object.entries(translations)
          .filter(([, value]) => value !== "")
          .map(([name, value]) => `${reference} ${reference_id} ${name}: ${value}`)
      )

    const addImage = async (name: string) =>
      await getContainer()
        .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
        .createImage({
          id: `sfimage_${name}`,
          file_id: name,
          url: `https://files.example.com/${name}.png`,
          name: `${name}.png`,
          type: "image/png",
          size: 70,
          width: 1,
          height: 1,
          created_by: null,
        })
    const imageOf = (name: string) => ({
      url: `https://files.example.com/${name}.png`,
      alt: "",
      width: 1,
      height: 1,
    })

    const untilWaiting = async () => {
      let waiting = 0
      for (let tries = 0; waiting < 1 && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        waiting = rows[0].count
      }
      expect(waiting).toBe(1)
    }

    /**
     * The events of the store's models from now on, each with how many rows its
     * table had for everyone else when it was sent.
     */
    const recordEvents = () => {
      const bus = getContainer().resolve(Modules.EVENT_BUS)
      const emit = bus.emit.bind(bus)
      const sent: { name: string; id: string; committed: number }[] = []
      jest.spyOn(bus, "emit").mockImplementation(async (...args) => {
        for (const { name, data } of [args[0]].flat() as Row[]) {
          if (name.startsWith("blocks.")) {
            const table = name.split(".")[1].replace(/-/g, "_")
            const { length } = await rows(table)
            sent.push({ name, id: data.id, committed: length })
          }
        }
        return await emit(...args)
      })
      return sent
    }
    /** Refuses the commit of a change to a table, after everything else. */
    const refuseCommit = async (table: string) => {
      await dbConnection.raw(
        `create function test_refuse() returns trigger language plpgsql as
         $$ begin raise exception 'Refused'; end $$`
      )
      await dbConnection.raw(
        `create constraint trigger test_refuse
         after insert or update or delete on ${table}
         deferrable initially deferred
         for each row execute function test_refuse()`
      )
      return async () =>
        await dbConnection.raw("drop function test_refuse cascade")
    }

    beforeEach(async () => {
      meanwhile = async () => undefined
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
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    describe("publishing", () => {
      it("writes both blocks, and a storefront reads them", async () => {
        const { id, quote, people, anna, carl } = await createBoth()
        expect(await everything()).toEqual(NOTHING)

        await publish(id)

        expect(await everything()).toMatchObject({
          testimonial: [
            { id: quote.id, entry_id: id, rank: 0, quote: "Lovely", photo: "" },
          ],
          team: [{ id: people.id, entry_id: id, rank: 1, heading: "Our team" }],
          team_member: [
            { id: anna.id, entry_id: id, block_id: people.id, rank: 0 },
            { id: carl.id, entry_id: id, block_id: people.id, rank: 1 },
          ],
        })
        const inEnglish = [
          {
            id: quote.id,
            type: "testimonial",
            fields: { quote: "Lovely", author: "Ben", photo: null },
          },
          {
            id: people.id,
            type: "team",
            fields: {
              heading: "Our team",
              members: [
                {
                  id: anna.id,
                  fields: { name: "Anna", role: "Anna's role", photo: null },
                },
                {
                  id: carl.id,
                  fields: { name: "Carl", role: "Carl's role", photo: null },
                },
              ],
            },
          },
        ]
        expect((await visit()).blocks).toEqual(inEnglish)

        // Field by field, with the original where there is no translation.
        const german = structuredClone(inEnglish) as Row[]
        german[0].fields.quote = "Herrlich"
        german[1].fields.heading = "Unser Team"
        german[1].fields.members[0].fields.role = "Weberin"
        expect((await visit(`?locale=${DE}`)).blocks).toEqual(german)
      })

      it("adds, moves, changes and removes a block and a member", async () => {
        const page = await createBoth()
        const { id, quote, people, anna, carl } = page
        await publish(id)
        const before = await everything()

        const { draft } = await saveOther(page)
        // Only what is new has a new id.
        const [first, added, last] = draft.blocks
        const [dora, second] = first.fields.members
        expect([first.id, last.id, second.id]).toEqual([
          people.id,
          quote.id,
          carl.id,
        ])
        expect(added.id).toMatch(/^testi_/)
        expect(dora.id).toMatch(/^teammember_/)
        // A save changes nothing that is live.
        expect(await everything()).toEqual(before)

        await publish(id, 2)

        expect(await everything()).toMatchObject({
          testimonial: [
            { id: added.id, rank: 1, quote: "New" },
            {
              id: quote.id,
              rank: 2,
              quote: "Changed",
              created_at: before.testimonial[0].created_at,
            },
          ],
          team: [{ id: people.id, rank: 0 }],
          team_member: [
            { id: dora.id, rank: 0, name: "Dora" },
            { id: carl.id, rank: 1, role: "Dyer" },
          ],
        })
        const { blocks } = await visit()
        expect(blocks.map((block: Row) => block.id)).toEqual([
          people.id,
          added.id,
          quote.id,
        ])
        // Those of the member that is gone went with it.
        expect((await translations()).join()).not.toContain(anna.id)

        await save(id, 2)
        await publish(id, 3)
        expect(await everything()).toEqual(NOTHING)
        expect(await translations()).toEqual([])
      })

      it("says where a required field is empty", async () => {
        const entry = await create(
          testimonial("", { fields: { author: "" } }),
          team([]),
          team([member("")])
        )
        const [quote, empty, people] = entry.draft.blocks
        const [nobody] = people.fields.members

        const refused = await post(`/${entry.id}/publish`, { revision: 1 })

        expect(problems(refused)).toEqual([
          `blocks.${quote.id}.fields.quote required`,
          `blocks.${empty.id}.fields.members required`,
          `blocks.${people.id}.fields.members.${nobody.id}.fields.name required`,
        ])
        expect(await everything()).toEqual(NOTHING)
      })
    })

    describe("a publish that fails", () => {
      it("in its transaction leaves the live rows as they were", async () => {
        const page = await createBoth()
        await publish(page.id)
        const before = await everything()
        const texts = await translations()
        const answer = await visit()
        await saveOther(page)
        const events = recordEvents()

        // On the last table to be written, and on the first.
        for (const table of ["team_member", "testimonial"]) {
          const allow = await refuseCommit(table)
          try {
            const { status } = await post(`/${page.id}/publish`, {
              revision: 2,
            })
            expect(status).toBe(500)
          } finally {
            await allow()
          }
          expect(await everything()).toEqual(before)
          expect(await translations()).toEqual(texts)
          expect(await visit()).toEqual(answer)
        }
        expect(events).toEqual([])

        await publish(page.id, 2)
        expect(await everything()).not.toEqual(before)
      })

      it("leaves the plugin's own rows when only the store's fail", async () => {
        const entry = await create(
          { type: "hero", fields: { heading: "Hello" } },
          testimonial("Lovely")
        )
        const allow = await refuseCommit("testimonial")
        try {
          const { status } = await post(`/${entry.id}/publish`, { revision: 1 })
          expect(status).toBe(500)
        } finally {
          await allow()
        }

        expect(await rows("storefront_studio_hero")).toEqual([])
        expect(await get(entry.id)).toMatchObject({
          status: "draft",
          live: null,
        })
      })

      it("in a later step puts the live rows back", async () => {
        const page = await createBoth()
        await publish(page.id)
        const before = await everything()
        const texts = await translations()
        await saveOther(page)
        let between: unknown
        meanwhile = async () => (between = await everything())

        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id: page.id, revision: 2, user_id: null },
          })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(between).not.toEqual(before)
        expect(await everything()).toEqual(before)
        expect(await translations()).toEqual(texts)
      })

      it("in a later step leaves nothing of a first publish", async () => {
        const { id } = await createBoth()

        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id, revision: 1, user_id: null },
          })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(await everything()).toEqual(NOTHING)
        expect(await translations()).toEqual([])
      })
    })

    it("is read all old or all new during a publish", async () => {
      const { id } = await create(
        testimonial("Old"),
        team([member("Old")])
      )
      await publish(id)
      // Lets the request read the page, and then makes it wait for the block.
      const publisher = await dbConnection.transaction()
      await publisher.raw("lock table testimonial in access exclusive mode")
      const request = visit()
      await untilWaiting()
      await publisher.raw(
        "update storefront_studio_entry set title = 'New' where id = ?",
        [id]
      )
      await publisher.raw("update testimonial set quote = 'New'")
      await publisher.raw("update team_member set name = 'New'")
      await publisher.commit()

      const texts = ({ title, blocks }: Row) => [
        title,
        blocks[0].fields.quote,
        blocks[1].fields.members[0].fields.name,
      ]
      expect(texts(await request)).toEqual(["About", "Old", "Old"])
      expect(texts(await visit())).toEqual(["New", "New", "New"])
    })

    describe("the events of the store's models", () => {
      it("are sent after the commit", async () => {
        const page = await createBoth()
        const { id, quote, people, anna, carl } = page
        const events = recordEvents()

        await publish(id)

        expect(events).toHaveLength(4)
        expect(events).toEqual(
          expect.arrayContaining([
            { name: "blocks.testimonial.created", id: quote.id, committed: 1 },
            { name: "blocks.team.created", id: people.id, committed: 1 },
            { name: "blocks.team-member.created", id: anna.id, committed: 2 },
            { name: "blocks.team-member.created", id: carl.id, committed: 2 },
          ])
        )

        // Those of the second publish too, and only those.
        events.length = 0
        const { draft } = await saveOther(page)
        await publish(id, 2)
        expect(events).toEqual(
          expect.arrayContaining([
            {
              name: "blocks.testimonial.created",
              id: draft.blocks[1].id,
              committed: 2,
            },
            { name: "blocks.testimonial.updated", id: quote.id, committed: 2 },
            { name: "blocks.team-member.deleted", id: anna.id, committed: 2 },
          ])
        )
        expect(events.map((event) => event.name)).not.toContain(
          "blocks.team.created"
        )
      })

      // All managers of a module share their listeners, unless they are told not to.
      it("still reach the store when its own service writes", async () => {
        const { id } = await createBoth()
        await publish(id)
        const events = recordEvents()

        const written = await blocksModule().createTestimonials({
          entry_id: id,
          rank: 5,
          quote: "Written by the store",
        })

        expect(events).toEqual([
          {
            name: "blocks.testimonial.created",
            id: written.id,
            committed: 2,
          },
        ])
      })

      it("are not sent after a rollback", async () => {
        const { id } = await createBoth()
        const events = recordEvents()
        const allow = await refuseCommit("team")
        try {
          expect((await post(`/${id}/publish`, { revision: 1 })).status).toBe(
            500
          )
        } finally {
          await allow()
        }

        expect(events).toEqual([])
      })
    })

    // Medusa does so in a store that is built as a bundle.
    it("waits for a module that is loaded when it is first used", async () => {
      const real = blocksModule() as Row
      let isLoaded = false
      const standIn = new Proxy({} as Row, {
        get: (_target, name) => {
          if (isLoaded) {
            const value = Reflect.get(real, name)
            return typeof value === "function" ? value.bind(real) : value
          }
          return typeof name === "symbol" || name === "then"
            ? undefined
            : async (...args: unknown[]) => {
                isLoaded = true
                return real[name](...args)
              }
        },
      })
      getContainer().register("blocks", asValue(standIn))
      try {
        const { id, quote } = await createBoth()
        expect(isLoaded).toBe(false)
        await publish(id)

        expect(isLoaded).toBe(true)
        expect((await visit()).blocks[0].id).toBe(quote.id)
      } finally {
        getContainer().register("blocks", asValue(real))
      }
    })

    // Only a module that loads its models itself gets past the start so.
    it("names a model that the module made no service for", async () => {
      const real = blocksModule() as Row
      const { teamService, teamMemberService } = real.__container__
      const rest = { teamService, teamMemberService }
      const incomplete = new Proxy(real, {
        get: (target, name) => {
          const value = name === "__container__" ? rest : Reflect.get(target, name)
          return typeof value === "function" ? value.bind(target) : value
        },
      })
      const message =
        'The module "blocks" has no service for the model "Testimonial" of a block or a content type, so no entry with it can be read or published. Export the model from a file directly in the module\'s folder "models"; Medusa skips subfolders and files with the name "index".'
      const { id } = await create(testimonial("Lovely"))
      const logged = jest
        .spyOn(
          getContainer().resolve(ContainerRegistrationKeys.LOGGER),
          "error"
        )
        .mockImplementation(() => undefined as any)
      getContainer().register("blocks", asValue(incomplete))
      try {
        await getContainer()
          .resolve<Row>(STOREFRONT_STUDIO_MODULE)
          .__hooks.onApplicationStart()
        expect(logged.mock.calls).toEqual([[message]])

        await expect(
          storefrontStudioPublishEntryWorkflow(getContainer()).run({
            input: { id, revision: 1, user_id: null },
          })
        ).rejects.toMatchObject({ message })
      } finally {
        getContainer().register("blocks", asValue(real))
      }
      expect(await get(id)).toMatchObject({ status: "draft" })
    })

    it("shows a draft in the preview, also in a language", async () => {
      const page = await createBoth()
      await publish(page.id)
      const { draft } = await saveOther(page)
      const { data } = await api.post(
        `${ENTRIES}/${page.id}/preview-token`,
        undefined,
        admin
      )
      const preview = async (query = ""): Promise<Row[]> =>
        (
          await api.get(`/store/content/preview/${page.id}${query}`, {
            headers: {
              ...storefront.headers,
              "x-storefront-studio-preview-token": data.token,
            },
          })
        ).data.entry.blocks

      const blocks = await preview()
      expect(blocks.map(({ id }) => id)).toEqual(
        draft.blocks.map(({ id }: Row) => id)
      )
      expect(blocks[0].fields.members).toEqual([
        {
          id: draft.blocks[0].fields.members[0].id,
          fields: { name: "Dora", role: "Dora's role", photo: null },
        },
        {
          id: page.carl.id,
          fields: { name: "Carl", role: "Dyer", photo: null },
        },
      ])
      const german = await preview(`?locale=${DE}`)
      expect(german[0].fields.heading).toBe("Unser Team")
      expect(german[2].fields.quote).toBe("Herrlich")
      // It writes nothing.
      expect((await visit()).blocks[0].fields.quote).toBe("Lovely")
    })

    it("does not overwrite a text that was edited in Medusa", async () => {
      const { id, quote, people, anna } = await createBoth()
      await publish(id)
      const edit = async (
        reference_id: string,
        texts: Record<string, string>
      ) => {
        const [found] = await medusa().listTranslations({
          reference_id,
          locale_code: DE,
        })
        const { status } = await api.post(
          "/admin/translations/batch",
          { update: [{ id: found.id, translations: texts }] },
          admin
        )
        expect(status).toBe(200)
      }
      await edit(quote.id, { quote: "Wunderbar" })
      await edit(anna.id, { role: "Meisterin" })

      const ofQuote = `blocks.${quote.id}.translations.${DE}.quote`
      const ofAnna = `blocks.${people.id}.fields.members.${anna.id}.translations.${DE}.role`
      const { medusa_edits } = await get(id)
      expect(medusa_edits).toHaveLength(2)
      expect(medusa_edits).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ofQuote,
            published: "Herrlich",
            medusa: "Wunderbar",
          }),
          expect.objectContaining({
            path: ofAnna,
            published: "Weberin",
            medusa: "Meisterin",
          }),
        ])
      )
      const refused = await post(`/${id}/publish`, { revision: 1 })
      expect(problems(refused).sort()).toEqual([
        `${ofAnna} changed_in_medusa`,
        `${ofQuote} changed_in_medusa`,
      ])
      expect((await visit(`?locale=${DE}`)).blocks[0].fields.quote).toBe(
        "Wunderbar"
      )
    })

    it("keeps an image that a block or a member uses", async () => {
      await addImage("quote")
      await addImage("member")
      const entry = await create(
        testimonial("Lovely", { fields: { photo: "sfimage_quote" } }),
        team([member("Anna", { fields: { photo: "sfimage_member" } })])
      )
      const remove = async (name: string): Promise<Row> =>
        await api
          .delete(`${IMAGES}/sfimage_${name}`, admin)
          .catch(({ response }) => response)
      const expectKept = async () => {
        for (const name of ["quote", "member"]) {
          const { status, data } = await remove(name)
          expect({ status, data }).toMatchObject({
            status: 400,
            data: { code: "image_in_use", used_in: [{ id: entry.id }] },
          })
        }
      }

      await expectKept()
      await publish(entry.id)
      // Not in the draft any more, but still live.
      await save(entry.id, 1)
      await expectKept()

      const { blocks } = await visit()
      expect(blocks[0].fields.photo).toEqual(imageOf("quote"))
      expect(blocks[1].fields.members[0].fields.photo).toEqual(
        imageOf("member")
      )

      await publish(entry.id, 2)
      jest
        .spyOn(getContainer().resolve(Modules.FILE), "deleteFiles")
        .mockResolvedValue(undefined)
      for (const name of ["quote", "member"]) {
        expect((await remove(name)).status).toBe(200)
      }
    })

    describe("a page that goes", () => {
      it("offline leaves no row and no translation", async () => {
        const { id } = await createBoth()
        await publish(id)
        expect(await translations()).toHaveLength(3)

        await change(`/${id}/unpublish`)

        expect(await everything()).toEqual(NOTHING)
        expect(await translations()).toEqual([])
      })

      it("offline comes back when a later step fails", async () => {
        const { id } = await createBoth()
        await publish(id)
        const before = await everything()
        const texts = await translations()

        await expect(
          failingUnpublishWorkflow(getContainer()).run({ input: { id } })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(await everything()).toEqual(before)
        expect(await translations()).toEqual(texts)
      })

      it("for good leaves no row and no translation of its own", async () => {
        const { id } = await createBoth()
        await publish(id)
        const other = await change("", {
          type: "page",
          title: "Other",
          slug: "other",
          blocks: [testimonial("Other", inGerman({ quote: "Andere" }))],
        })
        await publish(other.id)

        expect((await api.delete(`${ENTRIES}/${id}`, admin)).status).toBe(200)

        const [{ id: left }] = other.draft.blocks
        expect(await everything()).toMatchObject({
          ...NOTHING,
          testimonial: [{ id: left, entry_id: other.id }],
        })
        expect(await translations()).toEqual([
          `testimonial ${left} quote: Andere`,
        ])
      })
    })
  },
})
