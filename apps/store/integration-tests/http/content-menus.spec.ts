/** Menus: entries of the type `menu`, one for each place and sales channel. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  deleteSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const PLACEMENTS = "/admin/content/placements"
const DE = "de-DE"

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    let storefront: { headers: Record<string, string> }
    let webshop: string
    let outlet: string

    /** The answer to a request, also when it is an error. */
    const request = async (
      method: "get" | "post" | "delete",
      url: string,
      data?: object
    ): Promise<Row> =>
      await api
        .request({ method, url, data, ...admin })
        .catch(({ response }) => response)
    const post = async (path: string, body: object = {}) =>
      await request("post", `${ENTRIES}${path}`, body)
    /** The entry of a change that has to succeed. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data.entry
    }
    const get = async (id: string): Promise<Row> =>
      (await request("get", `${ENTRIES}/${id}`)).data.entry
    const tryToCreate = async (more: object = {}) =>
      await post("", { type: "menu", role: "header", title: "Main", ...more })
    const create = async (more: object = {}): Promise<Row> => {
      const { status, data } = await tryToCreate(more)
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry
    }
    const trySave = async (id: string, items: object[], more: object = {}) =>
      await post(`/${id}`, {
        revision: (await get(id)).draft.revision,
        title: "Main",
        fields: { items },
        ...more,
      })
    const save = async (
      id: string,
      items: object[],
      more: object = {}
    ): Promise<Row> => {
      const { status, data } = await trySave(id, items, more)
      expect({ status, errors: data.errors }).toEqual({ status: 200 })
      return data.entry
    }
    const tryPublish = async (id: string) =>
      await post(`/${id}/publish`, {
        revision: (await get(id)).draft.revision,
      })
    const publish = async (id: string): Promise<Row> =>
      await change(`/${id}/publish`, {
        revision: (await get(id)).draft.revision,
      })
    /** The path and the code of each error. */
    const problems = ({ status, data }: Row): string[] => {
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_content",
      })
      return data.errors.map(({ path, code }: Row) => `${path} ${code}`)
    }
    const refusal = ({ status, data }: Row) => ({ status, type: data.type })
    const NOT_ALLOWED = { status: 400, type: "not_allowed" }

    const item = (label: string, depth = 0, more: object = {}) => ({
      fields: { label, link: `/${label.toLowerCase()}`, depth },
      ...more,
    })
    const itemsOf = (entry: Row): Row[] => entry.draft.fields.items
    const rows = async (table: string, order = "id"): Promise<Row[]> =>
      (
        await dbConnection.raw("select * from ?? order by ??", [
          `storefront_studio_${table}`,
          order,
        ])
      ).rows
    const liveItems = async () =>
      (await rows("menu_item", "rank")).map(({ label, depth }) => [label, depth])

    beforeEach(async () => {
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      webshop = channels[0].id
      outlet = channels[1].id
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [webshop] },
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

    describe("creating a menu", () => {
      it("makes a draft with a name and a placement for its place", async () => {
        const entry = await create()
        expect(entry).toMatchObject({
          type: "menu",
          status: "draft",
          live: null,
          placements: [{ role: "menu:header", sales_channel_id: null }],
          draft: {
            revision: 1,
            title: "Main",
            slug: "",
            sales_channel_ids: null,
            fields: { items: [] },
            blocks: [],
          },
        })
      })

      it("has one for each place and channel, and returns the one there is", async () => {
        const answers = await Promise.all(
          Array.from({ length: 6 }, () => tryToCreate())
        )
        expect(new Set(answers.map(({ data }) => data.entry.id)).size).toBe(1)
        const byDefault = answers[0].data.entry.id
        const others = await Promise.all([
          create({ role: "footer" }),
          create({ sales_channel_id: webshop }),
          create({ role: "footer", sales_channel_id: webshop }),
        ])
        expect(
          new Set([byDefault, ...others.map(({ id }) => id)]).size
        ).toBe(4)
        // Not renamed: it is the one that is there.
        const again = await create({ title: "Other" })
        expect([again.id, again.draft.title]).toEqual([byDefault, "Main"])
      })

      it("is found by its place, with the number of its items", async () => {
        const main = await create()
        await save(main.id, [item("Shop"), item("Shirts", 1), item("About")])
        await create({ title: "Webshop", sales_channel_id: webshop })
        await create({ title: "Footer", role: "footer" })
        await post("", { type: "page", title: "Page" })
        const found = async (query: string) => {
          const { status, data } = await request(
            "get",
            `${ENTRIES}?order=title${query}`
          )
          expect(status).toBe(200)
          expect(data.count).toBe(data.entries.length)
          return data.entries.map(({ draft }: Row) => [
            draft.title,
            draft.item_count,
          ])
        }
        const header = [
          ["Main", 3],
          ["Webshop", 0],
        ]

        expect(await found("&type=menu")).toEqual([["Footer", 0], ...header])
        // A page has no list of its own.
        expect(await found("&type=page")).toEqual([["Page", null]])
        expect(await found("&role=menu:header")).toEqual(header)
        expect(await found("&role[]=menu:header&role[]=menu:footer")).toEqual([
          ["Footer", 0],
          ...header,
        ])
        expect(await found("&role=menu:header&q=web")).toEqual([["Webshop", 0]])
        expect(await found("&role=header")).toEqual([])
      })

      it("refuses a place that there is not, and what a menu cannot have", async () => {
        expect(problems(await tryToCreate({ role: undefined }))).toEqual([
          "role required",
        ])
        expect(problems(await tryToCreate({ role: "sidebar" }))).toEqual([
          "role invalid_option",
        ])
        expect(
          problems(
            await tryToCreate({ slug: "main", fields: {}, copy_default: true })
          ).sort()
        ).toEqual([
          "copy_default unknown_field",
          "fields unknown_field",
          "slug unknown_field",
        ])
        expect(problems(await tryToCreate({ title: 1 }))).toEqual([
          "title invalid_type",
        ])
        expect(
          (await tryToCreate({ sales_channel_id: "sc_gone" })).status
        ).toBe(400)
        for (const type of ["page", "settings"]) {
          expect(
            problems(
              await post("", { type, role: "header", copy_from: "x" })
            ).sort()
          ).toEqual(["copy_from unknown_field", "role unknown_field"])
        }
        expect(await rows("entry")).toEqual([])
        expect(await rows("placement")).toEqual([])
      })

      it("copies any other menu with its translations, and gives new ids", async () => {
        const main = await create()
        const { draft } = await save(main.id, [
          item("Shop"),
          item("Shirts", 1, {
            translations: { [DE]: { label: { value: "Hemden" } } },
          }),
        ])
        const copy = await create({
          role: "footer",
          sales_channel_id: outlet,
          title: "Copy",
          copy_from: main.id,
        })
        expect(copy.draft.title).toBe("Copy")
        expect(
          itemsOf(copy).map(({ fields, translations }) => ({
            fields,
            translations,
          }))
        ).toEqual(
          draft.fields.items.map(({ fields, translations }: Row) => ({
            fields,
            translations,
          }))
        )
        const ids = new Set(
          [...itemsOf(copy), ...draft.fields.items].map(({ id }) => id)
        )
        expect(ids.size).toBe(4)
      })

      it("refuses to copy what is no menu, unless there is one already", async () => {
        const page = await change("", { type: "page", title: "A", slug: "a" })
        for (const copy_from of [page.id, "sfentry_gone", "\0"]) {
          expect(problems(await tryToCreate({ copy_from }))).toEqual([
            "copy_from nothing_to_copy",
          ])
        }
        expect(await rows("placement")).toEqual([])
        const { id } = await create()
        expect((await create({ copy_from: "sfentry_gone" })).id).toBe(id)
      })
    })

    describe("the tree", () => {
      it("is published in its order and with its depths", async () => {
        const { id } = await create()
        await save(id, [
          item("Shop"),
          item("Table", 1),
          item("Runners", 2),
          item("Bath", 1),
          item("About"),
        ])
        await publish(id)
        expect(await liveItems()).toEqual([
          ["Shop", 0],
          ["Table", 1],
          ["Runners", 2],
          ["Bath", 1],
          ["About", 0],
        ])
      })

      it("refuses a depth that leads nowhere", async () => {
        const { id } = await create()
        expect(
          problems(await trySave(id, [item("A", 1), item("B", 2)]))
        ).toEqual(["fields.items.0.fields.depth invalid_depth"])
        expect(
          problems(await trySave(id, [item("A"), item("B", 2), item("C", 2)]))
        ).toEqual(["fields.items.1.fields.depth invalid_depth"])
        expect(
          problems(
            await trySave(id, [item("A"), item("B", 1), item("C", 2), item("D", 3)])
          )
        ).toEqual(["fields.items.3.fields.depth invalid_number"])
        expect((await get(id)).draft.revision).toBe(1)
      })

      it("keeps the ids of items that move, live too", async () => {
        const { id } = await create()
        const first = await save(id, [item("A"), item("B"), item("C", 1)])
        await publish(id)
        const [a, b, c] = itemsOf(first)
        const moved = await save(id, [
          { ...b, fields: { ...b.fields, depth: 0 } },
          { ...c, fields: { ...c.fields, depth: 1 } },
          { ...a, fields: { ...a.fields, depth: 2 } },
        ])
        expect(itemsOf(moved).map((row) => row.id)).toEqual([b.id, c.id, a.id])
        await publish(id)
        expect((await rows("menu_item", "rank")).map((row) => row.id)).toEqual([
          b.id,
          c.id,
          a.id,
        ])
        expect(await liveItems()).toEqual([
          ["B", 0],
          ["C", 1],
          ["A", 2],
        ])
      })
    })

    describe("publishing", () => {
      it("needs a name, and a label for each item", async () => {
        const { id } = await create({ title: "" })
        const entry = await save(id, [item("A"), item("")], { title: " " })
        expect(problems(await tryPublish(id)).sort()).toEqual([
          `fields.items.${itemsOf(entry)[1].id}.fields.label required`,
          "title required",
        ])
      })

      it("has a name in one language only, which no translation is missing for", async () => {
        const { id } = await create()
        expect(
          problems(
            await trySave(id, [], {
              translations: { [DE]: { title: { value: "Haupt" } } },
            })
          )
        ).toEqual([`translations.${DE}.title not_in_type`])
        await save(id, [
          item("Shop", 0, {
            translations: { [DE]: { label: { value: "Laden" } } },
          }),
          item("About"),
        ])
        const { data } = await request("get", `${ENTRIES}?type=menu&q=mai`)
        expect(data.entries).toHaveLength(1)
        expect(data.entries[0].translation_status).toEqual([
          { locale: DE, is_enabled: true, total: 2, missing: 1, outdated: 0 },
        ])
      })

      it("writes the translations of the items to Medusa", async () => {
        const { id } = await create()
        const entry = await save(id, [
          item("Shop", 0, {
            translations: { [DE]: { label: { value: "Laden" } } },
          }),
        ])
        await publish(id)
        const [found] = await getContainer()
          .resolve(Modules.TRANSLATION)
          .listTranslations({ reference_id: itemsOf(entry)[0].id })
        expect(found).toMatchObject({
          reference: "storefront_studio_menu_item",
          locale_code: DE,
          translations: { label: "Laden" },
        })
      })
    })

    describe("what a menu cannot do", () => {
      it("refuses to unpublish, duplicate, preview or place one", async () => {
        const { id, placements } = await create()
        await publish(id)
        for (const path of ["unpublish", "duplicate", "preview-token"]) {
          expect(refusal(await post(`/${id}/${path}`))).toEqual(NOT_ALLOWED)
        }
        expect(
          refusal(
            await request("post", PLACEMENTS, {
              role: "menu:footer",
              sales_channel_id: null,
              entry_id: id,
            })
          )
        ).toEqual(NOT_ALLOWED)
        expect(
          refusal(await request("delete", `${PLACEMENTS}/${placements[0].id}`))
        ).toEqual(NOT_ALLOWED)
      })

      it("is not among the entries of the Store API", async () => {
        await publish((await create()).id)
        const { response } = await api
          .get("/store/content/entries/menu", storefront)
          .catch((error) => error)
        expect(response.status).toBe(404)
      })
    })

    describe("deleting", () => {
      it("deletes any menu with its items and placement, also the default", async () => {
        const main = await create()
        await save(main.id, [
          item("Shop", 0, {
            translations: { [DE]: { label: { value: "Laden" } } },
          }),
        ])
        await publish(main.id)
        const own = await create({ sales_channel_id: webshop })
        for (const { id } of [own, main]) {
          const { status } = await request("delete", `${ENTRIES}/${id}`)
          expect(status).toBe(200)
        }
        for (const table of ["entry", "entry_version", "placement", "menu", "menu_item"]) {
          expect({ table, rows: await rows(table) }).toEqual({ table, rows: [] })
        }
        const texts = await getContainer()
          .resolve(Modules.TRANSLATION)
          .listTranslations({ reference: "storefront_studio_menu_item" })
        expect(texts).toEqual([])
      })

      it("deletes the menus and the settings of a deleted channel, and no other", async () => {
        const main = await create()
        const other = await create({ sales_channel_id: outlet })
        await create({ sales_channel_id: webshop })
        await create({ sales_channel_id: webshop, role: "footer" })
        await change("", { type: "settings", sales_channel_id: webshop })
        // Of a place that the option does not have any more.
        await dbConnection.raw(
          `update storefront_studio_placement set role = 'menu:sidebar'
           where role = 'menu:footer'`
        )
        await deleteSalesChannelsWorkflow(getContainer()).run({
          input: { ids: [webshop] },
        })
        let left: Row[] = []
        for (let tries = 0; tries < 100; tries++) {
          left = await rows("entry")
          if (left.length === 2) {
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
        expect(left.map(({ id }) => id).sort()).toEqual(
          [main.id, other.id].sort()
        )
        expect(await rows("placement")).toHaveLength(2)
      })
    })
  },
})
