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

/** An object in an answer of an API. */
export type Row = Record<string, any>

export const PHONE = { width: 390, height: 844 }

type Fixtures = {
  /** Sends a body to an admin route, and gives back the answer. */
  post: (path: string, body: object) => Promise<any>
  /** Gives back what an admin route answers. */
  get: (path: string) => Promise<any>
  /** Runs a query in the store's database, and gives back its rows. */
  sql: (query: string, values?: unknown[]) => Promise<any[]>
  /** Chooses the store's languages, as `setLocales` does. */
  setLanguages: (...codes: string[]) => Promise<void>
  /**
   * Every test starts with no content, with one sales channel and without languages,
   * whatever the one before left.
   */
  emptyStore: void
}

/**
 * Of this worker's store, by the email address. Each worker is a process of its own,
 * and a login holds for a day.
 */
const tokens = new Map<string, Promise<string>>()

/** Signs in without the browser once, and gives back the token from then on. */
async function tokenOf(request: APIRequestContext, user = ADMIN) {
  const login = async () => {
    const answer = await request.post("/auth/user/emailpass", { data: user })
    expect(answer.ok(), await answer.text()).toBe(true)
    return (await answer.json()).token as string
  }
  const token = tokens.get(user.email) ?? login()
  tokens.set(user.email, token)
  // One that failed is not kept for the tests that follow.
  return await token.catch((error) => {
    tokens.delete(user.email)
    throw error
  })
}

/** Signs in without the browser, and gives back the headers for a request. */
export async function signIn(request: APIRequestContext, user = ADMIN) {
  return { authorization: `Bearer ${await tokenOf(request, user)}` }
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
  setLanguages: async ({ get, post }, use) => {
    await use((...codes) => setLocales(get, post, ...codes))
  },
  emptyStore: [
    async ({ sql, setLanguages }, use) => {
      const [{ tables }] = await sql(
        `select string_agg(format('%I', tablename), ', ') as tables
         from pg_tables
         where schemaname = 'public' and tablename like 'storefront\\_studio\\_%'`
      )
      await truncate(sql, tables)
      await sql(
        "delete from sales_channel where name <> 'Default Sales Channel'"
      )
      if ((await sql("select id from store_locale where deleted_at is null limit 1")).length > 0) {
        await setLanguages()
      }
      await use()
    },
    { auto: true },
  ],
})

/**
 * Chooses the store's languages, as an admin does in Medusa. The next test starts
 * without any again.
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

/** Opens `path` in the admin as someone who has signed in. */
export async function openAdmin(page: Page, path: string): Promise<void> {
  const { origin } = new URL(process.env.BROWSER_TEST_URL!)
  // Where Medusa's admin keeps its login with this store's `ADMIN_AUTH_TYPE=jwt`.
  const name = "medusa_auth_token"
  const value = await tokenOf(page.request)
  await page.context().setStorageState({
    cookies: [],
    origins: [{ origin, localStorage: [{ name, value }] }],
  })
  await page.goto(`/app${path}`)
}
