/** What every browser test starts from. */
import { expect, test as base, type Page } from "@playwright/test"
import { Client } from "@medusajs/framework/pg"

export { expect }

export const ADMIN = { email: "admin@example.com", password: "supersecret" }

export const PHONE = { width: 390, height: 844 }

type Fixtures = {
  /** Sends a body to an admin route, and gives back the answer. */
  post: (path: string, body: object) => Promise<any>
  /** Runs a query in the store's database, and gives back its rows. */
  sql: (query: string, values?: unknown[]) => Promise<any[]>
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
  sql: async ({}, use) => {
    const client = new Client({
      connectionString: process.env.BROWSER_TEST_DATABASE_URL,
    })
    await client.connect()
    await use(async (query, values) => (await client.query(query, values)).rows)
    await client.end()
  },
  emptyStore: [
    async ({ sql }, use) => {
      const [{ tables }] = await sql(
        `select string_agg(format('%I', tablename), ', ') as tables
         from pg_tables
         where schemaname = 'public' and tablename like 'storefront\\_studio\\_%'`
      )
      await sql(`truncate ${tables}`)
      await sql(
        "delete from sales_channel where name <> 'Default Sales Channel'"
      )
      await use()
    },
    { auto: true },
  ],
})

/** The titles in the Pages list, without what stands beside them. */
export const titles = (page: Page) => page.locator("tbody .sfs-title > span")

/** Signs in on Medusa's own screen, which then opens `path`. */
export async function openAdmin(page: Page, path: string): Promise<void> {
  await page.goto(`/app${path}`)
  await page.getByPlaceholder("Email").fill(ADMIN.email)
  await page.getByPlaceholder("Password").fill(ADMIN.password)
  await page.getByRole("button", { name: "Continue with Email" }).click()
  if (path.includes("?")) {
    // Medusa's login forgets the query.
    await expect(page).toHaveURL(`/app${path.replace(/\?.*/, "")}`)
    await page.goto(`/app${path}`)
  }
}
