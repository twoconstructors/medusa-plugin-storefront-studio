/** What an admin sees of the messages from contact forms, and deletes. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import deleteOldFormMessages from "medusa-plugin-storefront-studio/jobs/storefront-studio-old-form-messages"
import { storefrontStudioSubmitFormWorkflow } from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/form-messages"
const MANY = 10_000

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    let admin: { headers: Record<string, string> }

    /** The answer to a request, also when it is an error. */
    const get = async (path = "", params: object = {}) =>
      await api
        .get(`${URL}${path}`, { ...admin, params })
        .catch(({ response }) => response)
    const remove = async (id: string) =>
      await api.delete(`${URL}/${id}`, admin).catch(({ response }) => response)

    const removeAll = async (body: object) =>
      await api
        .post(`${URL}/batch`, body, admin)
        .catch(({ response }) => response)
    const stored = async (): Promise<string[]> =>
      (
        await dbConnection.raw(
          "select id from storefront_studio_form_submission order by id"
        )
      ).rows.map(({ id }) => id)

    /** A message, received at noon on this day of December. Returns its id. */
    const receive = async (
      day: number,
      fields: { name: string; email?: string; message?: string },
      place: object = {}
    ): Promise<string> => {
      const { result } = await storefrontStudioSubmitFormWorkflow(
        getContainer()
      ).run({
        input: {
          place: {
            entry_id: "sfentry_contact",
            entry_type: "page",
            entry_title: "Contact us",
            block_id: "sfcontact_1",
            locale: null,
            sales_channel_id: "sc_web",
            ...place,
          },
          fields: { email: "a@example.com", message: "Hello", ...fields },
        },
      })
      await dbConnection.raw(
        "update storefront_studio_form_submission set created_at = ? where id = ?",
        [`2026-12-${day}T12:00:00Z`, result.id]
      )
      return result.id
    }

    /** The names in the answer, with the number of messages on all pages. */
    const names = async (params: object) => {
      const { status, data } = await get("", params)
      expect({ status, message: data.message }).toEqual({ status: 200 })
      return [data.count, data.form_messages.map(({ name }) => name)]
    }

    beforeEach(async () => {
      const email = "anna@example.com"
      const password = "supersecret"
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } })
      await createUserAccountWorkflow(getContainer()).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email, first_name: "Anna" },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      })
      admin = { headers: { authorization: `Bearer ${data.token}` } }
    })

    it("is read with where it came from", async () => {
      const id = await receive(
        20,
        { name: "Ilze", email: "ilze@example.com", message: "One\nTwo" },
        { locale: "de-DE", sales_channel_id: null }
      )
      const expected = {
        id,
        name: "Ilze",
        email: "ilze@example.com",
        message: "One\nTwo",
        entry_id: "sfentry_contact",
        entry_type: "page",
        entry_title: "Contact us",
        block_id: "sfcontact_1",
        locale: "de-DE",
        sales_channel_id: null,
        created_at: "2026-12-20T12:00:00.000Z",
      }

      expect((await get()).data).toEqual({
        form_messages: [expected],
        count: 1,
        offset: 0,
        limit: 20,
        keep_days: null,
      })
      expect((await get(`/${id}`)).data).toEqual({ form_message: expected })
    })

    it("is found by each of its texts, whatever they have in them", async () => {
      await receive(20, { name: "100% Linen_Fan" })
      await receive(21, { name: "Jo", email: "jo'x@example.com" })
      await receive(22, { name: "Mia", message: "C:\\temp; drop table?" })
      await receive(23, { name: "Tom" }, { entry_title: "U\u0308ber uns" })

      expect(await names({ q: "100% l" })).toEqual([1, ["100% Linen_Fan"]])
      expect(await names({ q: "n_f" })).toEqual([1, ["100% Linen_Fan"]])
      expect(await names({ q: "JO'X@" })).toEqual([1, ["Jo"]])
      expect(await names({ q: "c:\\TEMP; drop" })).toEqual([1, ["Mia"]])
      // Typed on a Mac, which can write the two dots on their own.
      expect(await names({ q: "u\u0308ber" })).toEqual([1, ["Tom"]])
      expect(await names({ q: "\u00fcber" })).toEqual([1, ["Tom"]])
      expect(await names({ q: "%" })).toEqual([1, ["100% Linen_Fan"]])
      expect(await names({ q: "nothing" })).toEqual([0, []])
      expect((await names({ q: "" }))[0]).toBe(4)
    })

    it("passes every filter that is given", async () => {
      await receive(20, { name: "A" }, { sales_channel_id: "sc_outlet" })
      await receive(21, { name: "B" }, { sales_channel_id: null })
      await receive(22, { name: "C" }, { entry_id: "sfentry_other" })
      await receive(23, { name: "D" })

      expect(await names({ sales_channel_id: "sc_web" })).toEqual([
        2,
        ["D", "C"],
      ])
      expect(
        await names({ sales_channel_id: ["sc_web", "sc_outlet"] })
      ).toEqual([3, ["D", "C", "A"]])
      expect(await names({ entry_id: "sfentry_other" })).toEqual([1, ["C"]])
      expect(
        await names({ created_at: { $gte: "2026-12-21", $lt: "2026-12-23" } })
      ).toEqual([2, ["C", "B"]])
      expect(
        await names({
          sales_channel_id: "sc_web",
          created_at: { $gte: "2026-12-23" },
          q: "d",
        })
      ).toEqual([1, ["D"]])
    })

    it("is sorted and comes in pages", async () => {
      await receive(20, { name: "bea" })
      await receive(22, { name: "Anna" })
      await receive(21, { name: "Carl" })

      expect(await names({})).toEqual([3, ["Anna", "Carl", "bea"]])
      expect(await names({ order: "created_at" })).toEqual([
        3,
        ["bea", "Carl", "Anna"],
      ])
      expect(await names({ order: "name" })).toEqual([
        3,
        ["Anna", "bea", "Carl"],
      ])
      expect(await names({ order: "-name", limit: 1, offset: 1 })).toEqual([
        3,
        ["bea"],
      ])
    })

    it.each([
      { order: "email" },
      { limit: 101 },
      { limit: MANY + 1, fields: "id" },
      { fields: "email" },
      { unknown: "1" },
      { q: "a\0" },
      { created_at: { $gte: "yesterday" } },
    ])("answers %j with an error", async (params) => {
      expect((await get("", params)).status).toBe(400)
    })

    it("is deleted for good, once", async () => {
      const id = await receive(20, { name: "Ilze" })
      const other = await receive(21, { name: "Other" })

      const answers = await Promise.all([remove(id), remove(id)])
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 404])
      expect(answers.find(({ status }) => status === 200).data).toEqual({
        id,
        object: "form_message",
        deleted: true,
      })

      const { rows } = await dbConnection.raw(
        "select id from storefront_studio_form_submission"
      )
      expect(rows).toEqual([{ id: other }])
      for (const gone of [id, "sfmessage_none", "%00"]) {
        expect((await get(`/${gone}`)).status).toBe(404)
        expect((await remove(gone)).status).toBe(404)
      }
    })

    describe("is deleted by itself", () => {
      const setKeepDays = (keepDays: number | null) => {
        const service = getContainer().resolve<any>("storefrontStudio")
        jest.replaceProperty(service, "options_", {
          ...service.options_,
          forms: { ...service.options_.forms, keepDays },
        })
      }
      /** Messages from this long ago. */
      const receiveOld = async (count: number, ago: string, name = "Old") =>
        await dbConnection.raw(
          `insert into storefront_studio_form_submission
             (id, entry_id, entry_type, block_id, name, email, message, created_at)
           select 'sfmessage_' || gen_random_uuid(), 'sfentry_x', 'page',
             'sfcontact_x', ?, 'a@example.com', 'Hi', now() - ?::interval
           from generate_series(1, ?)`,
          [name, ago, count]
        )
      const run = async () => await deleteOldFormMessages(getContainer())

      afterEach(() => {
        jest.restoreAllMocks()
      })

      it("after the days that the store keeps it, and is not before", async () => {
        await receiveOld(1, "30 days 1 minute")
        await receiveOld(1, "29 days 23 hours 59 minutes", "New")
        setKeepDays(30)

        expect((await get()).data.keep_days).toBe(30)
        await run()
        expect(await names({})).toEqual([1, ["New"]])
        await run()
        expect(await names({})).toEqual([1, ["New"]])
      })

      it("only when the store asks for it", async () => {
        await receiveOld(1, "20 years")
        await run()
        expect(await names({})).toEqual([1, ["Old"]])
      })

      it("in several batches, also by two servers at once", async () => {
        await receiveOld(2500, "8 days")
        await receiveOld(2, "6 days", "New")
        setKeepDays(7)
        const runs = jest.spyOn(
          getContainer().resolve<any>("storefrontStudio"),
          "deleteOldFormMessages"
        )

        await Promise.all([run(), run()])

        expect(await names({})).toEqual([2, ["New", "New"]])
        expect(runs.mock.calls.length).toBeGreaterThan(3)
      })
    })

    it("is deleted with others, all or none", async () => {
      const [a, b, c] = [
        await receive(20, { name: "A" }),
        await receive(21, { name: "B" }),
        await receive(22, { name: "C" }),
      ]
      for (const gone of ["sfmessage_none", "\0"]) {
        const { status } = await removeAll({ delete: [a, gone, b] })
        expect(status).toBe(gone === "\0" ? 400 : 404)
      }
      for (const body of [{}, { delete: [] }, { delete: a }, { delete: [1] }]) {
        expect((await removeAll(body)).status).toBe(400)
      }
      expect(await stored()).toHaveLength(3)

      const answer = await removeAll({ delete: [b, a, b] })
      expect(answer.status).toBe(200)
      expect(answer.data).toEqual({
        deleted: { ids: [b, a], object: "form_message", deleted: true },
      })
      expect(await stored()).toEqual([c])
    })

    it("is deleted by only one of two requests that overlap", async () => {
      const ids: string[] = []
      for (const day of [20, 21, 22]) {
        ids.push(await receive(day, { name: "A" }))
      }
      const [a, b, c] = ids
      const answers = await Promise.all([
        removeAll({ delete: [a, b] }),
        removeAll({ delete: [c, b] }),
      ])
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 404])
      expect(await stored()).toHaveLength(1)
    })

    it("is found by its id alone, and deleted with as many as one request takes", async () => {
      // One more than fits.
      await dbConnection.raw(
        `insert into storefront_studio_form_submission
           (id, entry_id, entry_type, block_id, entry_title, name, email, message)
         select 'sfmessage_' || lpad(n::text, 26, '0'), 'sfentry_1', 'page',
           'sfcontact_spam', 'Contact us', 'Spam', 'a@example.com', 'Buy'
         from generate_series(0, ${MANY}) n`
      )
      const kept = await receive(20, { name: "Ilze" })
      const params = { q: "buy", order: "name", fields: "id", limit: MANY }

      const { data } = await get("", params)
      expect(data).toEqual({
        form_messages: expect.any(Array),
        count: MANY + 1,
        offset: 0,
        limit: MANY,
      })
      expect(data.form_messages[0]).toEqual({ id: expect.any(String) })
      const ids: string[] = data.form_messages.map(({ id }) => id)
      expect(new Set(ids).size).toBe(MANY)
      const rest = await get("", { ...params, offset: MANY })
      const last = rest.data.form_messages[0].id

      expect((await removeAll({ delete: [...ids, last] })).status).toBe(400)
      expect((await removeAll({ delete: ids })).status).toBe(200)
      expect(await stored()).toEqual([kept, last].sort())
    })

    it("is not for anyone without an admin login", async () => {
      const id = await receive(20, { name: "Ilze" })
      admin = { headers: {} }
      for (const answer of [
        await get(),
        await get(`/${id}`),
        await remove(id),
        await removeAll({ delete: [id] }),
      ]) {
        expect(answer.status).toBe(401)
        expect(answer.data).toEqual({ message: "Unauthorized" })
      }
    })
  },
})
