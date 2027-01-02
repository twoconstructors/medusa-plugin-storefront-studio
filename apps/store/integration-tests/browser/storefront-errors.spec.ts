/** The example storefront while Medusa does not answer, or only in part. */
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { getFreePort } from "@medusajs/test-utils"
import { ENTRIES } from "./editor"
import { hero } from "./preview"
import {
  isReady,
  publishableKey,
  REVALIDATE_SECRET,
  start,
  stopProcess,
  STOREFRONT,
} from "./start-store"
import { expect, setLocales, test as base } from "./test"

const DE = "de-DE"

type Between = {
  /** Where a second storefront is, which asks the store through a server here. */
  url: string
  /** The paths that are answered with an error, by how they start. */
  broken: string[]
  /** The paths that the storefront asked for. */
  asked: string[]
}

const test = base.extend<{ isKeeping: boolean; between: Between }>({
  /** Whether the second storefront caches. */
  isKeeping: [false, { option: true }],
  between: async ({ isKeeping }, use) => {
    const broken: string[] = []
    const asked: string[] = []
    const server: Server = createServer(async ({ url = "", headers }, response) => {
      asked.push(url)
      if (broken.some((path) => url.startsWith(path))) {
        response.writeHead(500, { "content-type": "application/json" }).end("{}")
        return
      }
      const answer = await fetch(`${process.env.BROWSER_TEST_URL}${url}`, {
        headers: {
          "x-publishable-api-key": String(headers["x-publishable-api-key"]),
        },
      })
      response
        .writeHead(answer.status, { "content-type": "application/json" })
        .end(await answer.text())
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const medusa = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const port = String(await getFreePort())
    const url = `http://localhost:${port}`
    const storefront = start(
      require.resolve("next/dist/bin/next", { paths: [STOREFRONT] }),
      ["start", "--hostname", "localhost", "--port", port],
      {
        name: "storefront-errors",
        cwd: STOREFRONT,
        env: {
          MEDUSA_URL: medusa,
          MEDUSA_ADMIN_URL: medusa,
          STOREFRONT_URL: "",
          DEFAULT_LOCALE: "",
          MEDUSA_PUBLISHABLE_KEY: await publishableKey(
            process.env.BROWSER_TEST_DATABASE_URL!
          ),
          NEXT_TELEMETRY_DISABLED: "1",
          REVALIDATE_SECRET: isKeeping ? REVALIDATE_SECRET : "",
        },
      }
    )
    try {
      await isReady(storefront, url)
      asked.length = 0
      await use({ url, broken, asked })
    } finally {
      await stopProcess(storefront)
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  },
})

const about = {
  type: "page",
  title: "FAQ",
  slug: "faq",
  blocks: [hero("Questions", { button_label: "More", button_link: "/de/mehr" })],
  translations: { [DE]: { slug: "fragen" } },
}

test("a page that cannot be loaded says so, and can be tried again", async ({
  page,
  post,
  between: { url, broken },
}) => {
  const { entry } = await post(ENTRIES, about)
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  broken.push("/")

  const answer = await page.goto(`${url}/faq`)
  expect(answer?.status()).toBe(500)
  await expect(
    page.getByRole("heading", { name: "This page could not be loaded" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("heading")).toHaveText([
    "This page could not be loaded",
  ])

  broken.length = 0
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("heading")).toHaveText(["Questions"])
})

test("a page is shown when only the languages cannot be loaded", async ({
  page,
  get,
  post,
  between: { url, broken },
}) => {
  await setLocales(get, post, DE)
  try {
    const { entry } = await post(ENTRIES, about)
    await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
    broken.push("/store/locales")
    // It looks like a language.
    expect((await page.goto(`${url}/faq`))?.status()).toBe(200)
    // Without `STOREFRONT_URL`, there is no whole address to name.
    await expect(page.locator("link[rel=canonical]")).toHaveCount(0)

    broken.length = 0
    expect((await page.goto(`${url}/de/fragen`))?.status()).toBe(200)
    broken.push("/store/locales")
    // It knows them from before.
    expect((await page.goto(`${url}/de/fragen`))?.status()).toBe(200)
    await expect(page.locator("html")).toHaveAttribute("lang", DE)
    await expect(
      page.getByRole("link", { name: "Deutsch (Deutschland)" })
    ).toHaveAttribute("href", "/de/fragen")
    // Typed with its language, so it gets none.
    await expect(
      page.getByRole("link", { name: "More", exact: true })
    ).toHaveAttribute("href", "/de/mehr")
  } finally {
    await setLocales(get, post)
  }
})

test.describe("with a cache", () => {
  test.use({ isKeeping: true })

  test("the languages are not asked for on every visit", async ({
    page,
    get,
    post,
    between: { url, asked },
  }) => {
    await setLocales(get, post, DE)
    try {
      const { entry } = await post(ENTRIES, about)
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
      for (let visit = 0; visit < 4; visit++) {
        expect((await page.goto(`${url}/de/fragen`))?.status()).toBe(200)
      }
      const languages = asked.filter((path) => path.startsWith("/store/locales"))
      // Once by the proxy, and once for the links of the page.
      expect(languages.length).toBeLessThanOrEqual(2)

      // Products belong to Medusa, which tells nobody of every change to one.
      for (let visit = 0; visit < 2; visit++) {
        await page.goto(`${url}/products/nothing`)
      }
      expect(
        asked.filter((path) => path.startsWith("/store/products?")).length
      ).toBeGreaterThanOrEqual(2)

      // One that the store gets is there in a few seconds.
      await setLocales(get, post, DE, "lv-LV")
      await expect(async () => {
        expect((await page.goto(`${url}/lv/faq`))?.status()).toBe(200)
      }).toPass({ timeout: 15_000 })
    } finally {
      await setLocales(get, post)
    }
  })
})

test("no other site can show a page in a frame", async ({ request, post }) => {
  const { entry } = await post(ENTRIES, about)
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  for (const path of ["/faq", "/nothing", "/", "/products/nothing"]) {
    const answer = await request.get(
      `${process.env.BROWSER_TEST_STOREFRONT_URL}${path}`
    )
    expect(answer.headers()["content-security-policy"], path).toBe(
      "frame-ancestors 'self'"
    )
  }
})
