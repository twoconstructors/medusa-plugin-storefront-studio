/** A store's own content types: how they are defined, and what a wrong one says. */
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { model, Modules } from "@medusajs/framework/utils"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import { blockColumns, defineBlock } from "medusa-plugin-storefront-studio/blocks"
import {
  defineContentType,
  entryColumns,
  entryItemColumns,
  field,
} from "medusa-plugin-storefront-studio/content-types"
import {
  blockTypes,
  contentTypes,
  describeContentType,
} from "medusa-plugin-storefront-studio/definitions/index"
import { storeTypesNow } from "medusa-plugin-storefront-studio/definitions/registry"
import {
  registerStoreDefinitions,
  reportClashes,
} from "medusa-plugin-storefront-studio/definitions/store-definitions"
import studioModule from "medusa-plugin-storefront-studio/modules/storefront-studio"
import { OpeningHours } from "../../src/modules/locations/models/opening-hours"

jest.setTimeout(120 * 1000)

type Row = Record<string, any>

const text = (name: string, label: string, more: object = {}) => ({
  name,
  kind: "text",
  label,
  required: false,
  translatable: false,
  ...more,
})
const translatable = { translatable: true }

const SHOP_LOCATION = {
  type: "shop_location",
  label: "Shop location",
  plural: "Shop locations",
  path: "/locations/:slug",
  description: null,
  fields: [
    text("address", "Street address", { kind: "textarea", required: true, ...translatable }),
    text("phone", "Phone"),
    text("photo", "Photo", { kind: "image", ...translatable }),
    text("summary", "Summary", { kind: "textarea", ...translatable }),
    text("opened_on", "Open since", { kind: "date" }),
    text("hours", "Opening hours", {
      kind: "list",
      item_label: "Opening time",
      fields: [
        text("days", "Days", { required: true, ...translatable }),
        text("hours", "Hours", translatable),
      ],
    }),
    text("seo_title", "Title", translatable),
    text("seo_description", "Description", { kind: "textarea", ...translatable }),
    text("seo_image", "Sharing image", { kind: "image", ...translatable }),
    text("hide_from_search", "Hide from search engines", { kind: "boolean" }),
  ],
  together: [],
  is_addressed: true,
  is_named: false,
  has_blocks: true,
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

    const post = async (body: object): Promise<Row> =>
      await api
        .post("/admin/content/entries", body, admin)
        .catch(({ response }) => response)

    describe("the content type of the example store", () => {
      it("is described after the plugin's own", async () => {
        const { data } = await api.get("/admin/content/definitions", admin)

        expect(data.content_types.map(({ type }) => type)).toEqual([
          "page",
          "product",
          "collection",
          "category",
          "settings",
          "menu",
          "post",
          "post_category",
          "shop_location",
        ])
        expect(data.content_types.at(-1)).toEqual(SHOP_LOCATION)
      })

      it("is checked and stored in a draft as a page is", async () => {
        const { status, data } = await post({
          type: "shop_location",
          title: "Riga",
          slug: "riga",
          fields: {
            address: "Brīvības iela 1",
            opened_on: "2024-02-29",
            hours: [{ fields: { days: "Monday" } }],
          },
          blocks: [{ type: "testimonial", fields: { quote: "Lovely" } }],
        })

        expect(status).toBe(200)
        expect(data.entry).toMatchObject({
          type: "shop_location",
          draft: {
            title: "Riga",
            slug: "riga",
            fields: {
              address: "Brīvības iela 1",
              phone: "",
              opened_on: "2024-02-29",
              hours: [
                {
                  id: expect.stringMatching(/^shophours_/),
                  fields: { days: "Monday", hours: "" },
                },
              ],
              hide_from_search: false,
            },
            blocks: [{ type: "testimonial" }],
          },
        })

        const refused = await post({
          type: "shop_location",
          fields: { opened_on: "2025-02-29", city: "Riga", hours: [{ rank: 1 }] },
        })
        expect(refused.status).toBe(400)
        expect(
          refused.data.errors.map(({ path, code }) => [path, code])
        ).toEqual([
          ["fields.city", "unknown_field"],
          ["fields.opened_on", "invalid_date"],
          ["fields.hours.0.rank", "unknown_field"],
        ])
      })

      it("shares no name and no id prefix with a model of another module", () => {
        const logger = { error: jest.fn() }
        const types = storeTypesNow()

        expect(types).toHaveLength(1)
        reportClashes(types, MedusaModule.getAllJoinerConfigs(), logger)
        expect(logger.error).not.toHaveBeenCalled()

        const [{ definition }] = types
        const models = [typeModel({}, "product", "event")]
        reportClashes(
          [{ definition, module: "locations", models }],
          MedusaModule.getAllJoinerConfigs(),
          logger
        )
        expect(logger.error.mock.calls).toEqual([
          [
            expect.stringMatching(
              /^The model "Product" of the content type "shop_location" has the name of a model in the module "product",/
            ),
          ],
        ])
      })
    })
  },
})

const MODULES = { locations: { resolve: "./src/modules/locations" } }

/** A model with the columns of a content type and these. */
const typeModel = (columns: Row, name = "event", prefix = "event") =>
  model.define(name, { ...entryColumns(prefix), ...columns })
const itemModel = (columns: Row, name = "event_guest", prefix = "guest") =>
  model.define(name, { ...entryItemColumns(prefix), ...columns })

/** A content type that is right, but for what is given. */
const event = (more: Row = {}): any => ({
  type: "event",
  label: "Event",
  plural: "Events",
  path: "/events/:slug",
  module: "locations",
  model: typeModel({ place: model.text().translatable() }),
  fields: { place: field.text() },
  ...more,
})
/** Another one beside it. */
const other = (more: Row = {}) =>
  event({
    type: "other",
    path: "/others/:slug",
    model: typeModel({ place: model.text() }, "other", "other"),
    ...more,
  })
const withList = (list: Row = {}) =>
  event({
    model: typeModel({}),
    fields: {
      guests: field.list({
        itemLabel: "Guest",
        model: itemModel({ name: model.text() }),
        fields: { name: field.text() },
        ...list,
      }),
    },
  })

const register = (types: unknown, more: Row = {}) => () =>
  registerStoreDefinitions({ contentTypes: types, ...more }, MODULES)

/** After the tests with a store, whose types these replace. */
describe("the option contentTypes", () => {
  const OWN = [
    "page",
    "product",
    "collection",
    "category",
    "settings",
    "menu",
    "post",
    "post_category",
  ]
  beforeEach(() => registerStoreDefinitions({}, {}))

  it("fills the registry anew each time", () => {
    expect([...contentTypes.keys()]).toEqual(OWN)
    register([event()])()
    register([event(), other()])()
    expect([...contentTypes.keys()]).toEqual([...OWN, "event", "other"])
    register(undefined)()
    expect([...contentTypes.keys()]).toEqual(OWN)
  })

  it("has types with blocks unless they say no, and with or without fields", () => {
    const definition = defineContentType({
      type: "event",
      label: "Event",
      plural: "Events",
      path: "/events/:slug",
      module: "locations",
      model: typeModel({}),
      fields: {},
      hasBlocks: false,
    })
    register([definition, other()])()

    const [one, two] = [...contentTypes.values()]
      .slice(-2)
      .map((type) => describeContentType(type))
    expect(one).toEqual({
      type: "event",
      label: "Event",
      plural: "Events",
      path: "/events/:slug",
      description: null,
      fields: [],
      together: [],
      is_addressed: true,
      is_named: false,
      has_blocks: false,
    })
    expect(two.has_blocks).toBe(true)
  })

  it("can have the name of a block, and share its module with it", () => {
    const block = defineBlock({
      type: "event",
      label: "Event",
      module: "locations",
      model: model.define("event_block", blockColumns("eventblock")),
      fields: { place: field.text() },
    })
    expect(register([event()], { blocks: [block] })).toThrow(
      'The option "blocks[0].fields.place" of'
    )
    block.model = model.define("event_block", {
      ...blockColumns("eventblock"),
      place: model.text(),
    })
    register([event()], { blocks: [block] })()
    expect(contentTypes.has("event") && blockTypes.has("event")).toBe(true)
  })

  const place = () => model.text()
  it.each<[option: string, reason: string, types: unknown, more?: Row]>([
    ["contentTypes", "a list of content types", { event: event() }],
    ["contentTypes[0]", "defineContentType()", ["event"]],
    ["contentTypes[0].paths", "left out: a content type has only", [event({ paths: 1 })]],

    ["contentTypes[0].type", "a name of", [event({ type: "My event" })]],
    ["contentTypes[1].type", '"event" is repeated', [event(), other({ type: "event" })]],
    ...[...OWN, "http",
      "https", "mailto", "tel", "constructor",
    ].map((type): [string, string, unknown] => [
      "contentTypes[0].type",
      `"${type}" is a name that the plugin keeps`,
      [event({ type })],
    ]),
    ["contentTypes[0].label", "one entry", [event({ label: undefined })]],
    ["contentTypes[0].plural", "several entries", [event({ plural: " " })]],
    ["contentTypes[0].hasBlocks", "true or false", [event({ hasBlocks: "no" })]],

    ["contentTypes[0].path", '":slug" as its only placeholder', [event({ path: undefined })]],
    ["contentTypes[0].path", '":slug" as its only placeholder', [event({ path: "/events" })]],
    ["contentTypes[0].path", '":slug" as its only placeholder', [event({ path: "/events/:handle" })]],
    ["contentTypes[0].path", 'is that of "page"', [event({ path: "/:slug" })]],
    ["contentTypes[0].path", 'is that of "page"', [event({ path: "/info/:slug/" })], { paths: { page: "/info/:slug" } }],
    ["contentTypes[0].path", 'is that of "post"', [event({ path: "/blog/:slug" })]],
    ["contentTypes[0].path", 'is that of "product"', [event({ path: "/products/:slug" })]],
    ["contentTypes[1].path", 'is that of "event"', [event(), other({ path: "/events/:slug" })]],

    ["contentTypes[0].module", 'has no "gone"', [event({ module: "gone" })]],
    ["contentTypes[0].model", "model.define()", [event({ model: "Event" })]],
    ["contentTypes[0].model", 'entryColumns(), but its "entry_id"', [
      event({ model: model.define("event", { id: model.id({ prefix: "event" }).primaryKey(), place: place() }) }),
    ]],
    ["contentTypes[0].model", 'such as entryColumns("shoploc")', [
      event({ model: typeModel({ place: place() }, "event", "my_event") }),
    ]],
    // A block's model has more columns, which nothing would fill in.
    ["contentTypes[0].model", '"rank" has no field', [
      event({ model: model.define("event", { ...blockColumns("event"), place: place() }) }),
    ]],
    ["contentTypes[0].model", '"extra" has no field', [
      event({ model: typeModel({ place: place(), extra: model.text() }) }),
    ]],
    ["contentTypes[1].model", '"event" is that of "Event"', [
      event(),
      other({ model: typeModel({ place: place() }, "other", "event") }),
    ]],
    // Of one in a block too.
    ["blocks[0].model", '"Event" is there already', [event()], {
      blocks: [{ type: "note", label: "Note", module: "locations", model: model.define("event", { ...blockColumns("note"), place: place() }), fields: { place: field.text() } }],
    }],

    ["contentTypes[0].fields", "which can be empty", [event({ fields: undefined })]],
    ["contentTypes[0].fields.entry_id", 'has a "entry_id" already', [
      event({ fields: { entry_id: field.text() } }),
    ]],
    ["contentTypes[0].together", "at least two fields", [event({ together: [["place"]] })]],
    ["contentTypes[0].fields.guests.model", 'entryItemColumns(), but its "rank"', [
      withList({ model: typeModel({ name: place() }, "event_guest", "guest") }),
    ]],
    ["contentTypes[0].fields.guests.fields", "at least one field", [withList({ fields: {} })]],
    // Jest takes a last argument that is not there for a callback to wait for.
  ])("names %s and says %s", (option, reason, types, ...[more]) => {
    let message = ""
    try {
      register(types, more)()
    } catch (error) {
      message = error.message
    }

    expect(message).toMatch(
      `The option "${option}" of medusa-plugin-storefront-studio must be `
    )
    expect(message).toContain(reason)
    expect([...contentTypes.keys()]).toEqual(OWN)
  })

  it("stops the start of the plugin's module", async () => {
    const Service = studioModule.service as any
    const [check] = studioModule.loaders as any[]
    const configModule = { modules: MODULES }
    const container = { resolve: () => configModule }

    expect(
      () => new Service({ configModule }, { contentTypes: [event({ type: "page" })] })
    ).toThrow('The option "contentTypes[0].type" of')

    // Its module has the one and not the other.
    const hours = field.list({
      itemLabel: "Opening time",
      model: OpeningHours,
      fields: { days: field.text(), hours: field.text() },
    })
    await expect(
      check({
        container,
        options: { contentTypes: [event({ fields: { place: field.text(), hours } })] },
      })
    ).rejects.toThrow(
      'The option "contentTypes[0].model" of medusa-plugin-storefront-studio must be a model of the module "locations", whose service has no "Event"'
    )
  })
})

it("loads neither a service nor a screen with the entry point", () => {
  // In a process of its own, which has loaded nothing else of the plugin.
  const [names, files]: string[][] = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "-e",
        `const names = Object.keys(require("medusa-plugin-storefront-studio/content-types"))
         console.log(JSON.stringify([names, Object.keys(require.cache)]))`,
      ],
      {
        encoding: "utf8",
        cwd: join(__dirname, "../.."),
        env: { ...process.env, NODE_OPTIONS: "" },
      }
    )
  )

  expect(names.sort()).toEqual([
    "defineContentType",
    "entryColumns",
    "entryItemColumns",
    "field",
  ])
  const own = files
    .map((name) => name.replace(/\\/g, "/").split("/.medusa/server/src/")[1])
    .filter((name) => name !== undefined)
  expect(own).toContain("content-types.js")
  expect(
    own.filter(
      (name) =>
        /^(admin|api|workflows)\//.test(name) ||
        /(service|models\/.*|definitions\/registry)\.js$/.test(name)
    )
  ).toEqual([])
})
