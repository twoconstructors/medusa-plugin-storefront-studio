import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { version } from "medusa-plugin-storefront-studio/package.json"
import { helpersOf, type Config, type Row } from "./helpers"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/version"
const NPM = "https://registry.npmjs.org/"

medusaIntegrationTestRunner({
  testSuite: (suite) => {
    const { api } = suite
    const { signIn } = helpersOf(suite)

    let admin: Config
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
      admin = await signIn("Anna")
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    it("tells an admin the version and a newer one, and asks npm once", async () => {
      const { status } = await api.get(URL).catch(({ response }: Row) => response)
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
