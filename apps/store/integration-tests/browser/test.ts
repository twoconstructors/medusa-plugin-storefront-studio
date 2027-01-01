/** What every browser test starts from. */
import {
  expect,
  test as base,
  type APIRequestContext,
  type Page,
} from "@playwright/test"
import { Client } from "@medusajs/framework/pg"
import { ADMIN, startStore } from "./start-store"

export { ADMIN, expect }

export const PHONE = { width: 390, height: 844 }

type Fixtures = {
  /** Sends a body to an admin route, and gives back the answer. */
  post: (path: string, body: object) => Promise<any>
  /** Gives back what an admin route answers. */
  get: (path: string) => Promise<any>
  /** Runs a query in the store's database, and gives back its rows. */
  sql: (query: string, values?: unknown[]) => Promise<any[]>
  /** Every test starts with no content and with one sales channel. */
  emptyStore: void
}

/** Signs in without the browser, and gives back the headers for a request. */
export async function signIn(request: APIRequestContext, user = ADMIN) {
  const login = await request.post("/auth/user/emailpass", { data: user })
  const { token } = await login.json()
  return { authorization: `Bearer ${token}` }
}

/**
 * Empties the tables. The store can still be deleting what the test before had, such
 * as the descriptions of its products one after the other, and then the database
 * stops one of the two. Each try can meet the next of them.
 */
async function truncate(sql: Fixtures["sql"], tables: string) {
  const DEADLOCK = "40P01"
  const ATTEMPTS = 20
  for (let attempt = 1; ; attempt++) {
    try {
      await sql(`truncate ${tables}`)
      return
    } catch (error) {
      if ((error as { code?: string }).code !== DEADLOCK || attempt === ATTEMPTS) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
}

type WorkerFixtures = {
  /**
   * Whether the storefront caches. A file that chooses it with `test.use` gets a
   * worker, a store and a storefront of its own.
   */
  isCaching: boolean
  ownStore: void
}

export const test = base.extend<Fixtures, WorkerFixtures>({
  isCaching: [false, { scope: "worker", option: true }],
  /** Each worker has a store of its own. After a failed test, a new worker starts. */
  ownStore: [
    async ({ isCaching }, use, { workerIndex }) => {
      const store = await startStore(workerIndex, isCaching)
      process.env.BROWSER_TEST_URL = store.url
      process.env.BROWSER_TEST_STOREFRONT_URL = store.storefrontUrl
      process.env.BROWSER_TEST_DATABASE_URL = store.databaseUrl
      await use()
      await store.stop()
    },
    { scope: "worker", auto: true, timeout: 660_000 },
  ],
  baseURL: async ({}, use) => {
    await use(process.env.BROWSER_TEST_URL)
  },
  post: async ({ request }, use) => {
    const headers = await signIn(request)
    await use(async (path, body) => {
      const answer = await request.post(path, { data: body, headers })
      expect(answer.ok(), await answer.text()).toBe(true)
      return await answer.json()
    })
  },
  get: async ({ request }, use) => {
    const headers = await signIn(request)
    await use(async (path) => {
      const answer = await request.get(path, { headers })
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
      await truncate(sql, tables)
      await sql(
        "delete from sales_channel where name <> 'Default Sales Channel'"
      )
      await use()
    },
    { auto: true },
  ],
})

/**
 * Chooses the store's languages, as an admin does in Medusa. The tests start
 * without any, so one that chooses some takes them out again.
 */
export async function setLocales(
  get: Fixtures["get"],
  post: Fixtures["post"],
  ...codes: string[]
): Promise<void> {
  const { stores } = await get("/admin/stores")
  await post(`/admin/stores/${stores[0].id}`, {
    supported_locales: codes.map((locale_code) => ({ locale_code })),
  })
}

/** The titles in the Pages list, without what stands beside them. */
export const titles = (page: Page) => page.locator("tbody .sfs-title > a")

/** Signs in on Medusa's own screen, which is there already. */
export async function fillLogin(page: Page, user = ADMIN): Promise<void> {
  await page.getByPlaceholder("Email").fill(user.email)
  await page.getByPlaceholder("Password").fill(user.password)
  await page.getByRole("button", { name: "Continue with Email" }).click()
}

/** Signs in on Medusa's own screen, which then opens `path`. */
export async function openAdmin(page: Page, path: string): Promise<void> {
  await page.goto(`/app${path}`)
  await fillLogin(page)
  if (path.includes("?")) {
    // Medusa's login forgets the query.
    await expect(page).toHaveURL(`/app${path.replace(/\?.*/, "")}`)
    await page.goto(`/app${path}`)
  }
}
