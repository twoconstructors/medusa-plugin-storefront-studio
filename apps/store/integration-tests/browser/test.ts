/** What every browser test starts from. */
import { expect, test as base, type Page } from "@playwright/test"
import { Client } from "@medusajs/framework/pg"

export { expect }

export const ADMIN = { email: "admin@example.com", password: "supersecret" }

export const PHONE = { width: 390, height: 844 }

type Fixtures = {
  /** Sends a body to an admin route, and gives back the answer. */
  post: (path: string, body: object) => Promise<any>
  /** Every test starts with no content and with one sales channel. */
  emptyStore: void
}

export const test = base.extend<Fixtures>({
  baseURL: async ({}, use) => {
    await use(process.env.BROWSER_TEST_URL)
  },
  post: async ({ request }, use) => {
    const login = await request.post("/auth/user/emailpass", { data: ADMIN })
    const { token } = await login.json()
    await use(async (path, body) => {
      const answer = await request.post(path, {
        data: body,
        headers: { authorization: `Bearer ${token}` },
      })
      expect(answer.ok(), await answer.text()).toBe(true)
      return await answer.json()
    })
  },
  emptyStore: [
    async ({}, use) => {
      const client = new Client({
        connectionString: process.env.BROWSER_TEST_DATABASE_URL,
      })
      await client.connect()
      const { rows } = await client.query(
        `select string_agg(format('%I', tablename), ', ') as tables
         from pg_tables
         where schemaname = 'public' and tablename like 'storefront\\_studio\\_%'`
      )
      await client.query(`truncate ${rows[0].tables}`)
      await client.query(
        "delete from sales_channel where name <> 'Default Sales Channel'"
      )
      await client.end()
      await use()
    },
    { auto: true },
  ],
})

/** Signs in on Medusa's own screen, which then opens `path`. */
export async function openAdmin(page: Page, path: string): Promise<void> {
  await page.goto(`/app${path}`)
  await page.getByPlaceholder("Email").fill(ADMIN.email)
  await page.getByPlaceholder("Password").fill(ADMIN.password)
  await page.getByRole("button", { name: "Continue with Email" }).click()
}
