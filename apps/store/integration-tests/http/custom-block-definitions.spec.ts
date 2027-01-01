/** A store's own blocks: how they are defined, and what a wrong one says. */
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  isSharedConnectionSymbol,
  model,
  Modules,
} from "@medusajs/framework/utils"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import {
  blockColumns,
  defineBlock,
  field,
  itemColumns,
} from "medusa-plugin-storefront-studio/blocks"
import {
  blockTypes,
  describeBlock,
  describeDefinition,
} from "medusa-plugin-storefront-studio/definitions/index"
import type { StoreBlock } from "medusa-plugin-storefront-studio/definitions/registry"
import {
  registerStoreDefinitions,
  reportClashes,
} from "medusa-plugin-storefront-studio/definitions/store-definitions"
import studioModule, {
  STOREFRONT_STUDIO_MODULE,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import { Testimonial } from "../../src/modules/blocks/models/testimonial"
import { DeepLine, InIndex, Note, NoteLine, Spare } from "../fixtures/notes/models"

jest.setTimeout(120 * 1000)

type Row = Record<string, any>

const text = (name: string, label: string, more: object = {}) => ({
  name,
  kind: "text",
  label,
  required: false,
  translatable: true,
  ...more,
})

const TESTIMONIAL = {
  type: "testimonial",
  label: "Testimonial",
  description: "A quote with a name and photo",
  is_enabled: true,
  fields: [
    text("quote", "Quote", { kind: "textarea", required: true }),
    text("author", "Name"),
    text("photo", "Photo", { kind: "image" }),
  ],
  together: [],
}
const TEAM = {
  type: "team",
  label: "Team",
  description: "People with their role and photo",
  is_enabled: true,
  fields: [
    text("heading", "Heading"),
    text("members", "Members", {
      kind: "list",
      required: true,
      translatable: false,
      item_label: "Member",
      fields: [
        text("name", "Name", { required: true }),
        text("role", "Role"),
        text("photo", "Photo", { kind: "image" }),
      ],
    }),
  ],
  together: [],
}

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let admin: { headers: Record<string, string> }

    beforeEach(async () => {
      const login = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: login })
      await createUserAccountWorkflow(getContainer()).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: login.email, first_name: "Anna" },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", login)
      admin = { headers: { authorization: `Bearer ${data.token}` } }
    })

    const post = async (path: string, body: object): Promise<Row> =>
      await api
        .post(`/admin/content/entries${path}`, body, admin)
        .catch(({ response }) => response)

    describe("the blocks of the example store", () => {
      it("are described after the plugin's own", async () => {
        const { data } = await api.get("/admin/content/definitions", admin)

        expect(data.block_types.map(({ type }) => type)).toEqual([
          "hero",
          "product_grid",
          "image_with_text",
          "rich_text",
          "faq",
          "contact_form",
          "call_to_action",
          "testimonial",
          "team",
        ])
        expect(data.block_types.slice(-2)).toEqual([TESTIMONIAL, TEAM])
      })

      it("are checked and stored in a draft like the plugin's own", async () => {
        const german = { "de-DE": { role: { value: "Weberin" } } }
        const { status, data } = await post("", {
          type: "page",
          title: "About",
          slug: "about",
          blocks: [
            { type: "testimonial", fields: { quote: "Lovely", photo: "img" } },
            {
              type: "team",
              fields: {
                members: [
                  {
                    fields: { name: "Anna", role: "Weaver" },
                    translations: german,
                  },
                ],
              },
            },
          ],
        })

        expect(status).toBe(200)
        expect(data.entry.draft.blocks).toEqual([
          {
            id: expect.stringMatching(/^testi_/),
            type: "testimonial",
            locales: null,
            fields: { quote: "Lovely", author: "", photo: "img" },
            translations: {},
          },
          {
            id: expect.stringMatching(/^team_/),
            type: "team",
            locales: null,
            fields: {
              heading: "",
              members: [
                {
                  id: expect.stringMatching(/^teammember_/),
                  fields: { name: "Anna", role: "Weaver", photo: "" },
                  translations: {
                    "de-DE": { role: { value: "Weberin", original: "Weaver" } },
                  },
                },
              ],
            },
            translations: {},
          },
        ])
        const [quote, team] = data.entry.draft.blocks
        const [anna] = team.fields.members
        expect(data.warnings.map(({ path, code }) => [path, code])).toEqual([
          [`blocks.${quote.id}.fields.photo`, "unknown_image"],
          [
            `blocks.${team.id}.fields.members.${anna.id}.translations.de-DE`,
            "unknown_locale",
          ],
        ])

        const refused = await post("", {
          type: "page",
          blocks: [
            { type: "testimonial", fields: { quote: 5, stars: 3 } },
            { type: "team", fields: { members: [{ id: "x", rank: 1 }] } },
          ],
        })
        expect(refused.data.errors.map(({ path }) => path)).toEqual([
          "blocks.0.fields.stars",
          "blocks.0.fields.quote",
          "blocks.1.fields.members.x.rank",
        ])
      })

      // As with Medusa's cache and its translations: one list for all modules.
      it("share no name and no id prefix with a model of another module", () => {
        const { storeBlocks_ } = getContainer().resolve<{
          storeBlocks_: StoreBlock[]
        }>(STOREFRONT_STUDIO_MODULE)
        const logger = { error: jest.fn() }
        const report = (blocks: StoreBlock[]): string[] => {
          logger.error.mockClear()
          reportClashes(blocks, MedusaModule.getAllJoinerConfigs(), logger)
          return logger.error.mock.calls.map(([message]) => message)
        }

        expect(storeBlocks_).toHaveLength(2)
        expect(report(storeBlocks_)).toEqual([])

        // Not registered, so that the store keeps its own blocks.
        const { definition } = storeBlocks_[0]
        const clashing = (name: string, prefix: string): StoreBlock => ({
          definition,
          module: "blocks",
          models: [blockModel({}, name, prefix)],
        })
        expect(report([clashing("product", "note")])).toEqual([
          expect.stringMatching(
            /^The model "Product" of the block "testimonial" has the name of a model in the module "product",/
          ),
        ])
        expect(report([clashing("note", "prod")])).toEqual([
          expect.stringMatching(
            /^The model "Note" of the block "testimonial" has the id prefix "prod" of the model "Product" in the module "product",/
          ),
        ])
        // Another model of the same module.
        expect(report([clashing("note", "team")])).toEqual([
          expect.stringContaining('the model "Team" in the module "blocks"'),
        ])
      })
    })
  },
})

/** What the store's Medusa config has, as Medusa keeps it. */
const MODULES = { blocks: { resolve: "./src/modules/blocks" } }

/** A model with the columns of a block and these. */
const blockModel = (columns: Row, name = "note", prefix = "note") =>
  model.define(name, { ...blockColumns(prefix), ...columns })
const itemModel = (columns: Row, name = "note_line", prefix = "noteline") =>
  model.define(name, { ...itemColumns(prefix), ...columns })
/** For relations to a model that is no block. */
const Writer = model.define("writer", { id: model.id().primaryKey() })

/** A block that is right, but for what is given. */
const note = (more: Row = {}): any => ({
  type: "note",
  label: "Note",
  module: "blocks",
  model: blockModel({ body: model.text().translatable() }),
  fields: { body: field.text() },
  ...more,
})
/** The same with one field, and its column if it has one. */
const withField = (definition: unknown, column?: unknown, more: Row = {}) =>
  note({
    model: blockModel({ ...(column ? { value: column } : {}), ...more }),
    fields: { value: definition },
  })
/** The same with a list that has the field and its column. */
const withList = (list: Row = {}) =>
  note({
    model: blockModel({}),
    fields: {
      lines: field.list({
        itemLabel: "Line",
        model: itemModel({ body: model.text() }),
        fields: { body: field.text() },
        ...list,
      }),
    },
  })

const register = (blocks: unknown, modules: Row = MODULES) => () =>
  registerStoreDefinitions({ blocks }, modules)

/** After the tests with a store, whose blocks these replace. */
describe("the option blocks", () => {
  beforeEach(() => registerStoreDefinitions({}, {}))

  it("fills the registry anew each time", () => {
    const own = [...blockTypes.keys()]
    expect(own).toHaveLength(7)

    register([note()])()
    expect([...blockTypes.keys()]).toEqual([...own, "note"])
    // The same model again, as when a server starts a second time.
    register([note(), { ...withList(), type: "lines", model: blockModel({}, "lines", "lines") }])()
    expect([...blockTypes.keys()]).toEqual([...own, "note", "lines"])
    register(undefined)()
    expect([...blockTypes.keys()]).toEqual(own)
  })

  it("reads from the store's model what is translatable", () => {
    const definition = defineBlock({
      type: "note",
      label: "Note",
      module: "blocks",
      model: blockModel({
        body: model.text().translatable(),
        code: model.text(),
      }),
      fields: {
        body: field.text(),
        code: field.text(),
        lines: field.list({
          itemLabel: "Line",
          model: itemModel({ name: model.text().translatable() }),
          fields: { name: field.text() },
        }),
      },
      together: [["body", "code"]],
    })
    register([definition])()

    const { fields, together } = describeDefinition(blockTypes.get("note")!)
    expect(fields.map((one) => [one.name, one.translatable])).toEqual([
      ["body", true],
      ["code", false],
      ["lines", false],
    ])
    expect(fields[2].fields).toEqual([text("name", "Name")])
    expect(together).toEqual([["body", "code"]])
  })

  const options = [
    { value: "a", label: "A" },
    { value: "b", label: "B" },
  ] as const
  const choice = field.select({ options })
  const number = field.number({ min: 1, max: 5, default: 1 })
  const long = () => model.text().translatable()

  it.each([
    ["text", field.text(), long()],
    ["textarea", field.textarea(), model.text().default("")],
    ["rich_text", field.richText(), long()],
    ["image", field.image(), model.text().nullable()],
    ["link", field.link(), long()],
    ["select", choice, model.text()],
    ["collection", field.collection(), model.text()],
    // In a table of the plugin.
    ["products", field.products(), undefined],
    ["number", number, model.number()],
    ["date", field.date(), model.text()],
    ["boolean", field.boolean(), model.boolean()],
  ])("takes a field of the kind %s with its column", (kind, one, column) => {
    register([withField(one, column)])()

    const [described] = describeDefinition(blockTypes.get("note")!).fields
    expect(described).toMatchObject({ name: "value", kind })
  })

  it.each([
    ["text", field.text(), model.number()],
    ["textarea", field.textarea(), model.json()],
    ["rich_text", field.richText(), model.json()],
    ["image", field.image(), model.id()],
    ["link", field.link(), model.array()],
    ["select", choice, model.enum(["a", "b"])],
    ["select", choice, long()],
    ["collection", field.collection(), model.array()],
    ["collection", field.collection(), long()],
    ["number", number, model.float()],
    ["date", field.date(), model.dateTime()],
    ["date", field.date(), long()],
    ["number", number, model.bigNumber()],
    ["boolean", field.boolean(), model.text()],
    ["text", field.text(), model.text().computed()],
  ])("refuses a field of the kind %s with another column", (kind, one, column) => {
    expect(register([withField(one, column)])).toThrow(
      `The option "blocks[0].fields.value" of medusa-plugin-storefront-studio must be a field that fits its column: one of the kind "${kind}"`
    )
  })

  const other = { type: "other", model: blockModel({ body: long() }, "other", "other") }
  it.each<[option: string, reason: string, blocks: unknown]>([
    ["blocks", "a list of blocks", { note: note() }],
    ["blocks[0]", "defineBlock()", ["note"]],
    ["blocks[0].togehter", "left out", [note({ togehter: [] })]],

    ["blocks[0].type", "a name of", [note({ type: undefined })]],
    ["blocks[0].type", "a name of", [note({ type: "My note" })]],
    ["blocks[0].type", "a name of", [note({ type: "2_notes" })]],
    ["blocks[1].type", '"note" is repeated', [note(), note({ ...other, type: "note" })]],
    ["blocks[0].type", "the plugin's own", [note({ type: "hero" })]],
    ["blocks[0].type", "the plugin's own", [note({ type: "call_to_action" })]],
    ["blocks[0].label", "what editors call it", [note({ label: " " })]],
    ["blocks[0].description", "a sentence", [note({ description: 5 })]],

    ["blocks[0].module", "the name of the module", [note({ module: undefined })]],
    ["blocks[0].module", 'has no "gone"', [note({ module: "gone" })]],
    ["blocks[0].module", 'has no "constructor"', [note({ module: "constructor" })]],

    ["blocks[0].model", "model.define()", [note({ model: "Note" })]],
    ["blocks[0].model", 'blockColumns(), but its "entry_id"', [
      note({ model: model.define("note", { id: model.id({ prefix: "note" }).primaryKey(), body: long() }) }),
    ]],
    ["blocks[0].model", 'blockColumns(), but its "rank"', [
      note({ model: blockModel({ rank: model.text(), body: long() }) }),
    ]],
    ["blocks[0].model", 'blockColumns(), but its "locales"', [
      note({ model: itemModel({ body: long() }) }),
    ]],
    ["blocks[0].model", "an id prefix of", [note({ model: blockModel({ body: long() }, "note", "") })]],
    ["blocks[0].model", "an id prefix of", [note({ model: blockModel({ body: long() }, "note", "my_note") })]],
    ["blocks[0].model", '"sfhero" is that of "StorefrontStudioHero"', [
      note({ model: blockModel({ body: long() }, "note", "sfhero") }),
    ]],
    ["blocks[1].model", '"note" is that of "Note"', [
      note(),
      note({ type: "other", model: blockModel({ body: long() }, "other", "note") }),
    ]],
    ["blocks[1].model", '"Note" is there already', [
      note(),
      note({ type: "other", model: blockModel({ body: long() }, "note", "other") }),
    ]],
    ["blocks[0].model", '"StorefrontStudioHero" is there already', [
      note({ model: blockModel({ body: long() }, "storefront_studio_hero", "other") }),
    ]],
    ["blocks[0].model", '"extra" has no field', [
      note({ model: blockModel({ body: long(), extra: model.text() }) }),
    ]],
    ["blocks[0].model", 'its relation "writer"', [
      note({ model: blockModel({ body: long(), writer: model.belongsTo(() => Writer) }) }),
    ]],
    ["blocks[0].model", 'its relation "writer"', [
      note({ model: blockModel({ body: long(), writer: model.hasOne(() => Writer, { foreignKey: true }) }) }),
    ]],

    ["blocks[0].fields", "at least one field", [note({ fields: {} })]],
    ["blocks[0].fields.body", "helpers of field", [note({ fields: { body: "text" } })]],
    ["blocks[0].fields.body", "helpers of field", [note({ fields: { body: { kind: "text" } } })]],
    ["blocks[0].fields.body.label", "what editors call it", [
      note({ fields: { body: field.text({ label: "" }) } }),
    ]],
    ["blocks[0].fields.value", 'the model "Note" has no "value"', [withField(field.text())]],
    // As the plugin asked for until 0.2.0.
    ["blocks[0].fields.value", 'take "value" out of the model "Note"', [
      withField(field.products(), model.array()),
    ]],
    ["blocks[0].fields.value", "publish the entries with this field again", [
      withField(field.products(), model.array().nullable()),
    ]],
    ["blocks[0].fields.myText", "a name of", [
      note({ model: blockModel({ myText: long() }), fields: { myText: field.text() } }),
    ]],
    ["blocks[0].fields.rank", 'has a "rank" already', [note({ fields: { rank: number } })]],
    ["blocks[0].fields.created_at", 'has a "created_at" already', [
      note({ fields: { created_at: field.text() } }),
    ]],
    ["blocks[0].fields.constructor", 'has a "constructor"', [
      note({ model: blockModel({ constructor: long() }), fields: { constructor: field.text() } }),
    ]],
    ["blocks[0].fields.value.options", "at least one", [
      withField(field.select({ options: [] as any }), model.text()),
    ]],
    ["blocks[0].fields.value.options", "at least one", [
      withField(field.select({} as any), model.text()),
    ]],
    ["blocks[0].fields.value.options", "each value there once", [
      withField(field.select({ options: [options[0], options[0]] }), model.text()),
    ]],
    ["blocks[0].fields.value.options", "both filled in", [
      withField(field.select({ options: [{ value: "", label: "None" }] }), model.text()),
    ]],
    ["blocks[0].fields.value", "a default between them", [
      withField(field.number({ min: 1, max: 5, default: 9 }), model.number()),
    ]],
    ["blocks[0].fields.value", "whole numbers", [
      withField(field.number({ min: 0, max: 1e10, default: 1 }), model.number()),
    ]],
    ["blocks[0].fields.value.onlyWhen", "beside the field", [
      withField(field.products({ onlyWhen: { field: "gone", value: true } })),
    ]],
    ["blocks[0].fields.value.onlyWhen", "a value that it can have", [
      note({
        model: blockModel({ source: model.text() }),
        fields: {
          source: choice,
          value: field.products({ onlyWhen: { field: "source", value: "c" } }),
        },
      }),
    ]],
    ["blocks[0].together", "at least two fields", [note({ together: [["body"]] })]],
    ["blocks[0].together", "at least two fields", [note({ together: [["body", "gone"]] })]],

    ["blocks[0].fields.lines.itemLabel", "one item", [withList({ itemLabel: undefined })]],
    // Only the plugin's own menu is a tree.
    ["blocks[0].fields.lines.depthField", "left out", [
      note({
        model: blockModel({}),
        fields: {
          lines: {
            ...field.list({
              itemLabel: "Line",
              model: itemModel({ body: model.text() }),
              fields: { body: field.text() },
            }),
            depthField: "body",
          },
        },
      }),
    ]],
    ["blocks[0].fields.body.nameOf", "left out", [
      note({ fields: { body: { ...field.text(), nameOf: "link" } } }),
    ]],
    ["blocks[0].fields.lines.model", "model.define()", [withList({ model: "NoteLine" })]],
    ["blocks[0].fields.lines.model", 'itemColumns(), but its "block_id"', [
      withList({ model: blockModel({ body: long() }, "note_line", "noteline") }),
    ]],
    ["blocks[0].fields.lines.model", '"note" is that of "Note"', [
      withList({ model: itemModel({ body: long() }, "note_line", "note") }),
    ]],
    ["blocks[0].fields.lines.model", '"extra" has no field', [
      withList({ model: itemModel({ body: long(), extra: model.number() }) }),
    ]],
    ["blocks[0].fields.lines.model", 'its relation "writer"', [
      withList({ model: itemModel({ body: long(), writer: model.belongsTo(() => Writer) }) }),
    ]],
    ["blocks[0].fields.lines.fields", "at least one field", [withList({ fields: undefined })]],
    ["blocks[0].fields.lines.fields.body", 'the kind "number"', [withList({ fields: { body: number } })]],
    ["blocks[0].fields.lines.fields.gone", 'has no "gone"', [withList({ fields: { gone: field.text() } })]],
    ["blocks[0].fields.lines.fields.block_id", 'has a "block_id" already', [
      withList({ fields: { block_id: field.text() } }),
    ]],
    ["blocks[0].fields.lines.fields.more", "cannot have a list", [
      withList({ fields: { more: withList().fields.lines } }),
    ]],
  ])("names %s and says %s", (option, reason, blocks) => {
    const own = [...blockTypes.keys()]

    let message = ""
    try {
      register(blocks)()
    } catch (error) {
      message = error.message
    }

    expect(message).toMatch(
      `The option "${option}" of medusa-plugin-storefront-studio must be `
    )
    expect(message).toContain(reason)
    // Not the ones before it either.
    expect([...blockTypes.keys()]).toEqual(own)
  })

  it("takes a relation that can be saved without the other row", () => {
    register([
      note({
        model: blockModel({
          body: long(),
          writer: model.belongsTo(() => Writer).nullable(),
          readers: model.hasMany(() => Writer),
        }),
      }),
    ])()

    expect(blockTypes.has("note")).toBe(true)
  })

  it("refuses a module that is switched off or has a database of its own", () => {
    const message = /The option "blocks\[0\]\.module" .* "blocks" has one of its own/
    const database = { clientUrl: "postgres://localhost/other" }
    const withOptions = (moduleOptions: object) => ({
      blocks: { ...MODULES.blocks, options: moduleOptions },
    })
    expect(register([note()], withOptions({ database }))).toThrow(message)
    expect(register([note()], withOptions({ manager: {} }))).toThrow(message)
    expect(register([note()], { blocks: false })).toThrow('has no "blocks"')
    expect(
      register([note()], { blocks: { ...MODULES.blocks, disable: true } })
    ).toThrow('has no "blocks"')

    // Medusa gives a module with options the store's connection, and marks it.
    register(
      [note()],
      withOptions({ database, [isSharedConnectionSymbol]: true })
    )()
    expect(blockTypes.has("note")).toBe(true)
  })

  describe("with disabledBlocks", () => {
    const disable = (disabled: unknown) => () =>
      registerStoreDefinitions({ blocks: [note()], disabledBlocks: disabled }, MODULES)
    const enabled = () =>
      [...blockTypes.values()]
        .map(describeBlock)
        .flatMap(({ type, is_enabled }) => (is_enabled ? [type] : []))

    it("switches off the plugin's own blocks and the store's", () => {
      const own = [...blockTypes.keys()]
      disable(["hero", "note"])()

      // They stay in the registry, for the pages that have them.
      expect([...blockTypes.keys()]).toEqual([...own, "note"])
      expect(enabled()).toEqual(own.filter((type) => type !== "hero"))

      // Until the next start without the option.
      for (const none of [undefined, null, []]) {
        disable(["hero"])()
        disable(none)()
        expect(enabled()).toEqual([...own, "note"])
      }
    })

    it.each<[option: string, reason: string, disabled: unknown]>([
      ["disabledBlocks", "a list of the types", "hero"],
      ["disabledBlocks", "a list of the types", { hero: true }],
      ["disabledBlocks[1]", "call_to_action, note", ["hero", "call-to-action"]],
      ["disabledBlocks[0]", "the type of a block: hero, ", [5]],
      ["disabledBlocks[0]", "the type of a block", ["constructor"]],
    ])("names %s and says %s", (option, reason, disabled) => {
      const own = [...blockTypes.keys()]

      expect(disable(disabled)).toThrow(
        `The option "${option}" of medusa-plugin-storefront-studio must be `
      )
      expect(disable(disabled)).toThrow(reason)
      expect([...blockTypes.keys()]).toEqual(own)
      expect(enabled()).toEqual(own)
    })
  })

  it("stops the start of the plugin's module", async () => {
    const Service = studioModule.service as any
    const start =
      (blocks: unknown[], disabledBlocks?: unknown) => () =>
        new Service(
          { configModule: { modules: MODULES } },
          { blocks, disabledBlocks }
        )
    expect(start([note()], ["gone"])).toThrow(
      'The option "disabledBlocks[0]" of'
    )
    // What the module does before that, when Medusa starts.
    const [check] = studioModule.loaders as any[]
    const container = { resolve: () => ({ modules: MODULES }) }
    await expect(
      check({ container, options: { disabledBlocks: ["gone"] } })
    ).rejects.toThrow('The option "disabledBlocks[0]" of')

    expect(start([note({ type: "hero" })])).toThrow(
      'The option "blocks[0].type" of'
    )
    expect(start([note({ module: "gone" })])).toThrow(
      'The option "blocks[0].module" of'
    )
    expect(start([note()])).not.toThrow()
    expect(blockTypes.has("note")).toBe(true)
  })

  describe("a model that its module does not have", () => {
    const NOTES = join(__dirname, "../fixtures/notes")
    const OWN_LOADER = join(__dirname, "../fixtures/own-loader")

    /** What the plugin's module does before Medusa creates its service. */
    const load = async (resolve: string, ...blocks: unknown[]) => {
      const configModule = { modules: { blocks: { resolve } } }
      const [check] = studioModule.loaders as any[]
      const container = { resolve: () => configModule }
      await check({ container, options: { blocks } })
    }
    /** The error, without the plugin's name. */
    const refusal = async (resolve: string, ...blocks: unknown[]) =>
      await load(resolve, ...blocks).then(
        () => undefined,
        ({ message }) => message.replace(" of medusa-plugin-storefront-studio", "")
      )
    const withLines = (Line: unknown) =>
      note({
        type: "lines",
        fields: {
          body: field.text(),
          lines: field.list({
            itemLabel: "Line",
            model: Line as any,
            fields: { body: field.text() },
          }),
        },
      })

    it("is accepted when both the service and Medusa's folder have it", async () => {
      await load(NOTES, note({ model: Note }))
      await load(NOTES, { ...withLines(NoteLine), model: Note })
      await load(MODULES.blocks.resolve, note({
        type: "praise",
        model: Testimonial,
        fields: { quote: field.text() },
      }))
    })

    it("is refused when the service does not have it", async () => {
      const reason = (name: string) =>
        `must be a model of the module "blocks", whose service has no "${name}": add it there, as in MedusaService({ ${name} }).`

      expect(await refusal(NOTES, note({ model: Spare }))).toBe(
        `The option "blocks[0].model" ${reason("Spare")}`
      )
      // The items of a list have a table of their own.
      const Line = itemModel({ body: model.text() }, "gone_line", "goneline")
      expect(
        await refusal(NOTES, { ...withLines(Line), model: Note })
      ).toBe(`The option "blocks[0].fields.lines.model" ${reason("GoneLine")}`)
      // One that is not made with `MedusaService` has none.
      const bare = join(__dirname, "../fixtures/bare")
      expect(await refusal(bare, note({ model: Note }))).toBe(
        `The option "blocks[0].model" ${reason("Note")}`
      )
    })

    // Medusa makes a service only for the models that it finds itself.
    it("is refused in an index file and in a subfolder", async () => {
      const reason = (name: string) =>
        `must be a model that the module "blocks" exports from a file directly in its folder "models", but Medusa finds no "${name}" there: it skips subfolders and files with the name "index".`

      expect(
        await refusal(
          NOTES,
          note({ model: Note }),
          note({ type: "other", model: InIndex })
        )
      ).toBe(`The option "blocks[1].model" ${reason("InIndex")}`)
      expect(
        await refusal(NOTES, { ...withLines(DeepLine), model: Note })
      ).toBe(`The option "blocks[0].fields.lines.model" ${reason("DeepLine")}`)
    })

    it("is left to the module when that loads its models itself", async () => {
      await load(OWN_LOADER, note({ model: InIndex }))
      expect(await refusal(OWN_LOADER, note({ model: Note }))).toContain(
        'whose service has no "Note"'
      )
    })

    it("is left to Medusa when the module is not there", async () => {
      await load("./src/modules/gone", note({ model: Note }))
    })
  })

  it("logs a clash with another module when the application starts", async () => {
    const Service = studioModule.service as any
    const logger = { error: jest.fn() }
    MedusaModule.setJoinerConfig("diary", {
      serviceName: "diary",
      idPrefixToEntityName: { note: "DiaryNote" },
    })

    const service = new Service(
      { configModule: { modules: MODULES }, logger },
      { blocks: [note()] }
    )
    expect(logger.error).not.toHaveBeenCalled()
    await service.__hooks.onApplicationStart()

    expect(logger.error.mock.calls).toEqual([
      [expect.stringContaining('"note" of the model "DiaryNote" in the module "diary"')],
      // The store of the tests above has stopped, and its modules with it.
      [expect.stringMatching(/^The module "blocks" (.* cannot be loaded|has no service)/)],
    ])
    MedusaModule.unregisterModuleResolution("diary")
  })
})

it("loads neither a service nor a screen with the entry point", () => {
  // In a process of its own, which has loaded nothing else of the plugin.
  const loaded: string[] = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "-e",
        `const names = Object.keys(require("medusa-plugin-storefront-studio/blocks"))
         console.log(JSON.stringify([...names, ...Object.keys(require.cache)]))`,
      ],
      { encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } }
    )
  )
  const names = loaded.filter((name) => !/[\\/]/.test(name))
  const files = loaded
    .map((name) => name.replace(/\\/g, "/").split("/.medusa/server/src/")[1])
    .filter((name) => name !== undefined)

  expect(names.sort()).toEqual([
    "blockColumns",
    "defineBlock",
    "field",
    "itemColumns",
  ])
  expect(files).toContain("blocks.js")
  expect(
    files.filter(
      (name) =>
        !/^(blocks|definitions\/[a-z-]+|modules\/storefront-studio\/columns)\.js$/.test(
          name
        ) || name === "definitions/registry.js"
    )
  ).toEqual([])
})
