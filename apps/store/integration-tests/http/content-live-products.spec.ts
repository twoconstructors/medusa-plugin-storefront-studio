/** The products that live content shows: their rows, of the plugin's blocks and of a store's. */
import { dirname, join } from "node:path"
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
  deleteProductsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import { defineBlock, field } from "medusa-plugin-storefront-studio/blocks"
import { defineContentType } from "medusa-plugin-storefront-studio/content-types"
import { registerStoreDefinitions } from "medusa-plugin-storefront-studio/definitions/store-definitions"
import {
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioRemoveProductWorkflow,
} from "medusa-plugin-storefront-studio/workflows"
import { Team } from "../../src/modules/blocks/models/team"
import { TeamMember } from "../../src/modules/blocks/models/team-member"
import { Testimonial } from "../../src/modules/blocks/models/testimonial"
import { OpeningHours } from "../../src/modules/locations/models/opening-hours"
import { ShopLocation } from "../../src/modules/locations/models/shop-location"

jest.setTimeout(120 * 1000)

type Row = Record<string, any>

const ENTRIES = "/admin/content/entries"
const TABLE = "storefront_studio_product_in_entry"

type Updates = Record<"up" | "down", () => Promise<void>>

/** The update that moved the products of a grid out of its row. No entry point has it. */
const toJoinTable: new () => Updates = require(
  join(
    dirname(require.resolve("medusa-plugin-storefront-studio/package.json")),
    ".medusa/server/src/modules/storefront-studio/migrations",
    "Migration20270101182312"
  )
).Migration20270101182312

const failStep = createStep(
  "test-fail-live-products",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-live-products",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

/** The store's blocks and its type, with products in each place that can have some. */
const quoteBlock = (products?: any) =>
  defineBlock({
    type: "testimonial",
    label: "Testimonial",
    module: "blocks",
    model: Testimonial,
    fields: {
      quote: field.textarea(),
      ...(products && { products }),
      more: field.products(),
    },
  })
const teamBlock = defineBlock({
  type: "team",
  label: "Team",
  module: "blocks",
  model: Team,
  fields: {
    members: field.list({
      itemLabel: "Member",
      model: TeamMember,
      fields: { name: field.text(), favourites: field.products() },
    }),
  },
})
const shopType = defineContentType({
  type: "shop_location",
  label: "Shop location",
  plural: "Shop locations",
  path: "/locations/:slug",
  module: "locations",
  model: ShopLocation,
  fields: {
    address: field.textarea(),
    window: field.products(),
    hours: field.list({
      itemLabel: "Days",
      model: OpeningHours,
      fields: { days: field.text(), offers: field.products() },
    }),
  },
})
const start = (...blocks: unknown[]) =>
  registerStoreDefinitions(
    { blocks, contentTypes: [shopType] },
    {
      blocks: { resolve: "./src/modules/blocks" },
      locations: { resolve: "./src/modules/locations" },
    }
  )

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config
    let shirt: string
    let cap: string
    let belt: string

    const products = () => getContainer().resolve(Modules.PRODUCT)

    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data.entry
    }
    const create = async (slug: string, ...blocks: object[]) =>
      await change("", { type: "page", title: slug, slug, blocks })
    const save = async ({ id, draft }: Row, ...blocks: object[]) => {
      const { revision, title, slug } = draft
      return await change(`/${id}`, { revision, title, slug, blocks })
    }
    const publish = async ({ id, draft }: Row) =>
      await change(`/${id}/publish`, { revision: draft.revision })
    const live = async (slug: string, ...blocks: object[]) =>
      await publish(await create(slug, ...blocks))

    const visit = async (slug: string): Promise<Row> =>
      (await api.get(`/store/content/entries/page/${slug}`, storefront)).data
        .entry
    /** The ids in the fields of a page's blocks, in short. */
    const shown = async (slug: string, name = "products") =>
      (await visit(slug)).blocks.map(({ fields }: Row) =>
        fields[name]?.map(({ id }: Row) => id)
      )
    const rows = async (): Promise<Row[]> =>
      (
        await dbConnection.raw(
          `select * from ${TABLE} order by reference, reference_id, field, rank`
        )
      ).rows
    /** What the rows say, in the order of the places. */
    const stored = async () =>
      (await rows()).map(({ reference, reference_id, field, product_id, rank }) =>
        [reference, reference_id, field, product_id, rank]
      )
    const ids = async () => (await rows()).map(({ id }) => id).sort()

    const grid = (chosen: string[], more: object = {}) => ({
      type: "product_grid",
      fields: { products: chosen, ...more },
    })
    const quote = (fields: object) => ({ type: "testimonial", fields })

    const until = async (isDone: () => Promise<boolean>) => {
      for (let tries = 0; tries < 200; tries++) {
        if (await isDone()) {
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
      throw new Error("It did not happen")
    }
    const untilOneWaits = async () =>
      await until(async () => {
        const { rows } = await dbConnection.raw(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`
        )
        return rows[0].count === 1
      })
    const deleteProduct = async (id: string) =>
      await deleteProductsWorkflow(getContainer()).run({ input: { ids: [id] } })
    const takeOut = async (product_id: string) =>
      (
        await storefrontStudioRemoveProductWorkflow(getContainer()).run({
          input: { product_id },
        })
      ).result.entry_ids

    beforeEach(async () => {
      start(quoteBlock(field.products()), teamBlock)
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

      const titles = ["Shirt", "Cap", "Belt"]
      const made = await products().createProducts(
        titles.map((title) => ({ title, status: "published" as const }))
      )
      ;[shirt, cap, belt] = titles.map(
        (title) => made.find((product) => product.title === title)!.id
      )
    })

    describe("the rows", () => {
      it("are one for each product, in the block's order, and keep their ids", async () => {
        const entry = await live("shop", grid([cap, shirt]), grid([shirt]))
        const [first, second] = entry.draft.blocks
        expect(await rows()).toHaveLength(3)
        const ofFirst = (await rows()).filter(
          ({ reference_id }) => reference_id === first.id
        )
        expect(ofFirst).toMatchObject([
          {
            id: expect.stringMatching(/^sfproductin_/),
            entry_id: entry.id,
            reference: "storefront_studio_product_grid",
            field: "products",
            product_id: cap,
            rank: 0,
          },
          { product_id: shirt, rank: 1 },
        ])
        const idOf = Object.fromEntries(
          ofFirst.map(({ product_id, id }) => [product_id, id])
        )

        // A save changes nothing that is live.
        const saved = await save(entry, {
          ...first,
          fields: { ...first.fields, products: [shirt, belt, cap] },
        })
        expect(await shown("shop")).toEqual([[cap, shirt], [shirt]])
        await publish(saved)
        expect(await shown("shop")).toEqual([[shirt, belt, cap]])
        expect(await rows()).toMatchObject([
          { id: idOf[shirt], reference_id: first.id, rank: 0 },
          { product_id: belt, reference_id: first.id, rank: 1 },
          { id: idOf[cap], reference_id: first.id, rank: 2 },
        ])
        expect((await rows()).map((row) => row.reference_id)).not.toContain(
          second.id
        )

        await change(`/${entry.id}/unpublish`)
        expect(await rows()).toEqual([])
      })

      it("go with the entry", async () => {
        const entry = await live("shop", grid([cap]))
        await live("other", grid([cap]))
        await api.delete(`${ENTRIES}/${entry.id}`, admin)
        expect(await rows()).toHaveLength(1)
        // Also when it is deleted past the plugin.
        await dbConnection.raw("delete from storefront_studio_entry")
        expect(await rows()).toEqual([])
      })

      it("are put back when a later step of a publish fails", async () => {
        const entry = await live("shop", grid([cap, shirt]))
        const before = await rows()
        const saved = await save(entry, grid([belt]))
        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: {
              id: entry.id,
              revision: saved.draft.revision,
              user_id: null,
            },
          })
        ).rejects.toMatchObject({ message: "A later step" })
        expect(
          (await rows()).map(({ updated_at: _at, ...row }) => row)
        ).toEqual(before.map(({ updated_at: _at, ...row }) => row))
        expect(await shown("shop")).toEqual([[cap, shirt]])
      })
    })

    describe("of what a store defines", () => {
      it("are there for two fields of a block and for the items of a list", async () => {
        const entry = await live(
          "shop",
          quote({ quote: "Lovely", products: [cap, shirt], more: [shirt] }),
          {
            type: "team",
            fields: {
              members: [
                { fields: { name: "Anna", favourites: [belt, cap] } },
                { fields: { name: "Ben", favourites: [] } },
                { fields: { name: "Carl", favourites: [cap] } },
              ],
            },
          }
        )
        const [said, team] = entry.draft.blocks
        const [anna, , carl] = team.fields.members
        const expected = [
          ["team_member", anna.id, "favourites", belt, 0],
          ["team_member", anna.id, "favourites", cap, 1],
          ["team_member", carl.id, "favourites", cap, 0],
          ["testimonial", said.id, "more", shirt, 0],
          ["testimonial", said.id, "products", cap, 0],
          ["testimonial", said.id, "products", shirt, 1],
        ]
        expect((await stored()).sort()).toEqual(expected.sort())

        const [first, second] = (await visit("shop")).blocks
        expect(first.fields).toEqual({
          quote: "Lovely",
          products: [{ id: cap }, { id: shirt }],
          more: [{ id: shirt }],
        })
        expect(
          second.fields.members.map(({ fields }: Row) => fields.favourites)
        ).toEqual([[{ id: belt }, { id: cap }], [], [{ id: cap }]])
      })

      it("are there for a type's own fields, also in a list of entries", async () => {
        const shop = async (slug: string, window: string[], offers: string[]) =>
          await publish(
            await change("", {
              type: "shop_location",
              title: slug,
              slug,
              fields: { window, hours: [{ fields: { days: "Mon", offers } }] },
              // Not in the answer with the list.
              blocks: [grid([belt])],
            })
          )
        const riga = await shop("riga", [cap, shirt], [belt])
        await shop("berlin", [belt], [])

        const fieldsOf = ({ fields }: Row) => [
          fields.window.map(({ id }: Row) => id),
          fields.hours[0].fields.offers.map(({ id }: Row) => id),
        ]
        const path = "/store/content/entries/shop_location"
        const { data } = await api.get(path, storefront)
        expect(data.entries.map(fieldsOf)).toEqual([
          [[belt], []],
          [[cap, shirt], [belt]],
        ])
        const one = await api.get(`${path}/riga`, storefront)
        expect(fieldsOf(one.data.entry)).toEqual([[cap, shirt], [belt]])

        // The row of the type's fields keeps its id, and so do its products.
        const before = await ids()
        await publish(riga)
        expect(await ids()).toEqual(before)
      })

      it("stay while the block's definition is gone, and go with the entry", async () => {
        const entry = await live("shop", quote({ products: [cap] }), grid([belt]))
        const [, chosen] = entry.draft.blocks
        const before = await ids()

        start(teamBlock)
        expect(await shown("shop")).toEqual([[belt]])
        const saved = await save(entry, chosen)
        await publish(saved)
        expect(await ids()).toEqual(before)

        start(quoteBlock(field.products()), teamBlock)
        // In any order: both blocks were the first when they were published.
        expect((await shown("shop")).sort()).toEqual([[cap], [belt]].sort())

        start(teamBlock)
        await api.delete(`${ENTRIES}/${entry.id}`, admin)
        expect(await rows()).toEqual([])
      })

      // The store's module has no table for a new model here, so a block of the store
      // has the table of another one.
      it("do not stop a publish when the block has another model", async () => {
        const entry = await live("shop", quote({ products: [cap] }))
        start({ ...quoteBlock(field.products()), model: Team, fields: { products: field.products() } })
        const [block] = entry.draft.blocks
        const saved = await save(entry, { ...block, fields: { products: [cap] } })
        await publish(saved)
        expect(await shown("shop")).toEqual([[cap]])
        expect((await rows()).map(({ reference }) => reference)).toEqual([
          "team",
          "testimonial",
        ])
      })

      it("stay while the field is gone, and go with its block", async () => {
        const entry = await live("shop", quote({ products: [cap], more: [belt] }))
        start(quoteBlock(), teamBlock)
        expect(await shown("shop")).toEqual([undefined])
        await publish(entry)
        expect(await rows()).toHaveLength(2)

        start(quoteBlock(field.products()), teamBlock)
        expect(await shown("shop")).toEqual([[cap]])

        start(quoteBlock(), teamBlock)
        await publish(await save(entry))
        expect(await rows()).toEqual([])
      })
    })

    describe("a product that is deleted in Medusa", () => {
      it("is taken out of everything that is live, and stays in the draft", async () => {
        const shop = await live("shop", grid([cap, shirt, belt]))
        const other = await live("other", quote({ products: [shirt] }))
        const versions = async () =>
          (
            await dbConnection.raw(
              "select id, content from storefront_studio_entry_version order by id"
            )
          ).rows
        const before = await versions()

        // As the admin does it.
        await api.delete(`/admin/products/${shirt}`, admin)
        await until(async () => (await rows()).length === 2)

        expect(await shown("shop")).toEqual([[cap, belt]])
        expect(await shown("other")).toEqual([[]])
        expect(await versions()).toEqual(before)
        const { data } = await api.get(`${ENTRIES}/${shop.id}`, admin)
        expect(data.entry.draft.blocks[0].fields.products).toEqual([
          cap,
          shirt,
          belt,
        ])
        expect(data.entry.status).toBe("published")
        // Nothing is left to do for it.
        expect(await takeOut(shirt)).toEqual([])
        expect(other.status).toBe("published")
      })

      it("is taken out by hand, unless the product is there", async () => {
        const shop = await live("shop", grid([cap, shirt]))
        expect(await takeOut(shirt)).toEqual([])
        expect(await shown("shop")).toEqual([[cap, shirt]])

        // Without an event.
        await products().softDeleteProducts([shirt])
        expect(await takeOut(shirt)).toEqual([shop.id])
        expect(await shown("shop")).toEqual([[cap]])
      })

      it("stays when it is restored while the change waits for the entry", async () => {
        const shop = await live("shop", grid([shirt]))
        await products().softDeleteProducts([shirt])
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select id from storefront_studio_entry where id = ? for update",
          [shop.id]
        )
        const taking = takeOut(shirt)
        await untilOneWaits()
        await products().restoreProducts([shirt])
        await holder.commit()

        expect(await taking).toEqual([])
        expect(await shown("shop")).toEqual([[shirt]])
      })

      it("is taken out although its description cannot be deleted", async () => {
        await live("shop", grid([cap]))
        const entry = await change("", { type: "product", product_id: cap })
        // The database refuses it.
        await dbConnection.raw(
          `create function test_refuse() returns trigger language plpgsql as
           $$ begin raise exception 'Refused'; end $$`
        )
        await dbConnection.raw(
          `create trigger test_refuse before delete on storefront_studio_entry
           for each row execute function test_refuse()`
        )
        try {
          await deleteProduct(cap)
          await until(async () => (await rows()).length === 0)
        } finally {
          await dbConnection.raw("drop function test_refuse cascade")
        }
        const { rows: left } = await dbConnection.raw(
          "select id from storefront_studio_entry where id = ?",
          [entry.id]
        )
        expect(left).toHaveLength(1)
      })
    })

    it("are moved from the row of each grid by the update to this table", async () => {
      const shop = await live("shop", grid([cap, shirt]), grid([belt]))
      const other = await live("other", grid([shirt]))
      const byCollection = (
        await products().createProductCollections({ title: "Summer" })
      ).id
      await live(
        "summer",
        grid([cap], { source: "collection", collection: byCollection })
      )
      await create("draft", grid([cap]))
      const before = await stored()
      expect(before).toHaveLength(4)
      const run = async (direction: "up" | "down") => {
        const queries: string[] = []
        const migration: Updates = Object.assign(
          Object.create(toJoinTable.prototype),
          { addSql: (query: string) => queries.push(query) }
        )
        await migration[direction]()
        for (const query of queries) {
          await dbConnection.raw(query)
        }
      }

      await run("down")
      const { rows: lists } = await dbConnection.raw(
        `select g.id, g.products from storefront_studio_product_grid g
         join storefront_studio_entry e on e.id = g.entry_id
         where e.id = any(?) order by e.created_at, g.rank`,
        [[shop.id, other.id]]
      )
      expect(lists.map((row: Row) => row.products)).toEqual([
        [cap, shirt],
        [belt],
        [shirt],
      ])
      // As it was before: one that is not shown has its list too.
      await dbConnection.raw(
        `update storefront_studio_product_grid set products = ?
         where source = 'collection'`,
        [[cap]]
      )
      await run("up")

      expect(await stored()).toEqual(before)
      expect(await shown("shop")).toEqual([[cap, shirt], [belt]])
      expect(await shown("other")).toEqual([[shirt]])
      // And can be published again.
      await publish(shop)
      expect(await stored()).toEqual(before)
    })
  },
})
