import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import { version } from "medusa-plugin-storefront-studio/package.json"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/version"
const NPM = "https://registry.npmjs.org/"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let admin: { headers: Record<string, string> }
    /** How often npm was asked. */
    let asked: number

    beforeEach(async () => {
      const original = global.fetch
      asked = 0
      jest.spyOn(global, "fetch").mockImplementation(async (url, init) => {
        if (!String(url).startsWith(NPM)) {
          return original(url, init)
        }
        asked += 1
        return Response.json({ version: "999.0.0" })
      })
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

    afterEach(() => {
      jest.restoreAllMocks()
    })

    it("tells an admin the version and a newer one, and asks npm once", async () => {
      const { status } = await api.get(URL).catch(({ response }) => response)
      expect(status).toBe(401)
      await api.get("/admin/content/storefronts", admin)
      expect(asked).toBe(0)

      const before = Date.now()
      const first = await api.get(URL, admin)
      expect(first.status).toBe(200)
      expect(first.data).toEqual({
        version,
        newer_version: "999.0.0",
        checked_at: expect.any(String),
      })
      expect(Date.parse(first.data.checked_at)).toBeGreaterThanOrEqual(before)

      expect((await api.get(URL, admin)).data).toEqual(first.data)
      expect(asked).toBe(1)
    })
  },
})
