import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import type { Page } from "@playwright/test"
import {
  alert,
  button,
  editor,
  ENTRIES,
  expectLive,
  field,
  PATH,
  progress,
  prompt,
  tab,
  tapHeight,
  toggle,
  watchChanges,
} from "./editor"
import {
  hero,
  longText,
  setStorefronts,
  tokenFor,
  type Storefront,
} from "./preview"
import { expect, openAdmin, PHONE, test as base } from "./test"

/** Another storefront, written by hand, which shows only its name. */
type Outlet = {
  url: string
  /** Whether its preview page says that it listens. */
  isConnected: boolean
  /** Whether it reloads for each message, as it should not. */
  isReloading: boolean
  /** How often its preview page was loaded. */
  loads: number
}

const READY = { source: "storefront-studio", type: "ready" }

const test = base.extend<{
  storefront: string
  outlet: Outlet
  /** Creates a page with these blocks, and gives back its id. */
  create: (blocks: object[], draft?: object) => Promise<string>
}>({
  storefront: async ({}, use) => {
    await use(process.env.BROWSER_TEST_STOREFRONT_URL!)
  },
  outlet: async ({ baseURL }, use) => {
    const outlet: Outlet = {
      url: "",
      isConnected: true,
      isReloading: false,
      loads: 0,
    }
    const reload = `addEventListener("message", () => location.reload())`
    const ready = `parent.postMessage(
      ${JSON.stringify(READY)},
      ${JSON.stringify(baseURL)}
    )`
    const server = createServer((request, response) => {
      const isPreview = request.url!.startsWith("/shop/drafts?")
      outlet.loads += isPreview ? 1 : 0
      const script = [
        ...(outlet.isReloading ? [reload] : []),
        ...(outlet.isConnected ? [ready] : []),
      ].join(";")
      response.writeHead(isPreview ? 200 : 404, { "content-type": "text/html" })
      response.end(`<h1>Outlet</h1><script>${script}</script>`)
    })
    await new Promise<void>((done) => server.listen(0, "localhost", done))
    const { port } = server.address() as AddressInfo
    outlet.url = `http://localhost:${port}/shop`
    await use(outlet)
    server.closeAllConnections()
    server.close()
  },
  create: async ({ post }, use) => {
    await use(async (blocks, draft) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About us",
        slug: "about-us",
        blocks,
        ...draft,
      })
      return entry.id
    })
  },
})

const outletSite = (
  { url }: Outlet,
  sales_channel_ids: string[] | null = null
): Storefront => ({
  name: "Linen Outlet",
  url,
  sales_channel_ids,
  preview_path: "/drafts",
})

const TOKENS = `**${ENTRIES}/*/preview-token`

const frameElement = (page: Page) => editor(page).locator("iframe")
const preview = (page: Page) => editor(page).frameLocator("iframe")
const headings = (page: Page) => preview(page).getByRole("heading")
/** The storefront's own window, once it is there. */
const frameOf = async (page: Page) =>
  (await (await frameElement(page).elementHandle())!.contentFrame())!
const addressBar = (page: Page) => editor(page).locator(".sfs-preview-address")
/** What is in front of the storefront while the page has no blocks. */
const noBlocks = (page: Page) =>
  editor(page).getByText("Blocks you add show up here.")
const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Storefront to preview" })
const channel = (page: Page, name: string) =>
  editor(page).getByRole("checkbox", { name, exact: true })

/** Marks the page in the frame, which a reload would forget. */
async function markPreview(page: Page) {
  const frame = await frameOf(page)
  await frame.evaluate(() => (document.body.dataset.isSame = "true"))
  return () =>
    expect(preview(page).locator("body")).toHaveAttribute("data-is-same", "true")
}

test("what is typed appears in the preview, which stays where it is", async ({
  page,
  storefront,
  create,
}) => {
  const id = await create([hero("Before"), longText()])
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText("Before")
  await expect(addressBar(page)).toHaveText(
    `Address of the page: ${storefront.replace("http://", "")}/about-us`
  )
  // There is only one storefront, so there is nothing to choose.
  await expect(selector(page)).toHaveCount(0)
  // The form is beside the preview, and not in another tab.
  await expect(tab(page, "Preview")).toBeHidden()
  const expectSame = await markPreview(page)
  const frame = await frameOf(page)
  await preview(page).getByText("Line 59").scrollIntoViewIfNeeded()
  const scrolled = await frame.evaluate(() => window.scrollY)
  expect(scrolled).toBeGreaterThan(300)

  await toggle(page, "Hero: Before").click()
  await field(page, "Heading").fill("")
  await field(page, "Heading").pressSequentially("After")

  await expect(headings(page)).toHaveText("After")
  await expect(field(page, "Heading")).toBeFocused()
  await expectSame()
  expect(await frame.evaluate(() => window.scrollY)).toBe(scrolled)
})

test("a block that is moved or removed is so in the preview", async ({
  page,
  create,
}) => {
  const id = await create([hero("One"), hero("Two"), hero("Three")])
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText(["One", "Two", "Three"])
  const expectSame = await markPreview(page)

  await toggle(page, "Hero: Three").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(headings(page)).toHaveText(["One", "Three", "Two"])

  await editor(page).getByRole("button", { name: "Hero: One actions" }).click()
  await page.getByRole("menuitem", { name: "Remove" }).click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(headings(page)).toHaveText(["Three", "Two"])
  await expectSame()
})

test("the preview is on a storefront that shows the page's channels", async ({
  page,
  storefront,
  outlet,
  create,
  get,
  post,
}) => {
  const { sales_channels } = await get("/admin/sales-channels")
  const { sales_channel } = await post("/admin/sales-channels", {
    name: "Outlet",
  })
  await setStorefronts(
    page,
    {
      name: "Baltic Linen",
      url: storefront,
      sales_channel_ids: [sales_channels[0].id],
      preview_path: "/preview",
    },
    outletSite(outlet, [sales_channel.id])
  )
  const id = await create([hero("Hello")])
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText("Hello")
  await expect(selector(page)).toHaveText("Baltic Linen")

  // Only the preview is another one.
  const sent = watchChanges(page)
  await selector(page).click()
  await expect(page.getByRole("option")).toHaveText([
    "Baltic Linen",
    "Linen Outlet",
  ])
  await page.getByRole("option", { name: "Linen Outlet" }).click()
  await expect(headings(page)).toHaveText("Outlet")
  await expect(addressBar(page)).toContainText(
    `${outlet.url.replace("http://", "")}/about-us`
  )
  await expect(progress(page)).toHaveText("Saved")
  expect(sent).toEqual([])

  // The page leaves the chosen one, and then the other one too.
  await tab(page, "Settings").click()
  await editor(page).getByRole("radio", { name: "Only some" }).click()
  await channel(page, "Default Sales Channel").click()
  await expect(headings(page)).toHaveText("Hello")
  await expect(selector(page)).toHaveCount(0)
  await channel(page, "Default Sales Channel").click()
  await expect(
    editor(page).getByRole("heading", { name: "No storefront shows this page" })
  ).toBeVisible()
  await expect(frameElement(page)).toHaveCount(0)
  for (const name of ["Tablet", "Reload preview", "Open preview in a new tab"]) {
    await expect(button(page, name)).toBeDisabled()
  }
  await button(page, "Reload preview").hover()
  await expect(page.getByRole("tooltip")).toHaveText(
    "No storefront shows this page"
  )

  // Into the one that was chosen before.
  await channel(page, "Outlet").click()
  await expect(headings(page)).toHaveText("Outlet")
})

test("another storefront is shown only when the page leaves this one", async ({
  page,
  storefront,
  outlet,
  create,
  get,
  post,
}) => {
  const { sales_channels } = await get("/admin/sales-channels")
  const { sales_channel } = await post("/admin/sales-channels", {
    name: "Outlet",
  })
  await setStorefronts(
    page,
    {
      name: "Baltic Linen",
      url: storefront,
      sales_channel_ids: [sales_channels[0].id],
      preview_path: "/preview",
    },
    outletSite(outlet, [sales_channel.id])
  )
  const id = await create([hero("Hello")], {
    sales_channel_ids: [sales_channel.id],
  })
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText("Outlet")
  const expectSame = await markPreview(page)

  // The first in the option shows it now too, but nobody chose that.
  await tab(page, "Settings").click()
  await channel(page, "Default Sales Channel").click()
  await expect(selector(page)).toHaveText("Linen Outlet")
  await expectSame()
})

test("the homepage is at the storefront's own address", async ({
  page,
  storefront,
  create,
  post,
}) => {
  const id = await create([hero("Welcome")])
  await post(`${ENTRIES}/${id}/publish`, { revision: 1 })
  await post("/admin/content/placements", {
    role: "homepage",
    entry_id: id,
    sales_channel_id: null,
  })
  await openAdmin(page, `${PATH}/${id}`)

  await expect(addressBar(page)).toHaveText(
    `Address of the page: ${storefront.replace("http://", "")}`
  )
})

test("the preview has the width of a desktop, a tablet or a phone", async ({
  page,
  create,
}) => {
  const id = await create([hero("Hello")])
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText("Hello")
  const expectSame = await markPreview(page)
  const frame = await frameOf(page)
  const width = () => frame.evaluate(() => window.innerWidth)
  const room = await editor(page)
    .locator(".sfs-preview")
    // Without what is left free around it.
    .evaluate(({ clientWidth }) => clientWidth - 32)
  expect(room).toBeGreaterThan(768)

  await expect(button(page, "Desktop")).toHaveAttribute("aria-pressed", "true")
  expect(await width()).toBe(room)
  await button(page, "Tablet").click()
  await expect.poll(width).toBe(768)
  await button(page, "Phone").click()
  await expect.poll(width).toBe(390)
  await expect(button(page, "Phone")).toHaveAttribute("aria-pressed", "true")
  await expect(button(page, "Desktop")).toHaveAttribute("aria-pressed", "false")
  await button(page, "Desktop").click()
  await expect.poll(width).toBe(room)
  await expectSame()

  // From the start again, but as wide as before.
  await button(page, "Phone").click()
  await button(page, "Reload preview").click()
  await expect(preview(page).locator("body[data-is-same]")).toHaveCount(0)
  await expect(headings(page)).toHaveText("Hello")
  expect(await (await frameOf(page)).evaluate(() => window.innerWidth)).toBe(390)
})

test("the token is renewed before it expires", async ({ page, create }) => {
  const id = await create([hero("Before")])
  let asked = 0
  page.on("request", (request) => {
    if (request.url().endsWith("/preview-token")) {
      asked++
    }
  })
  await page.clock.install()
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText("Before")
  const expectSame = await markPreview(page)
  const frame = await frameOf(page)
  const first = frame.url()
  expect(asked).toBe(1)

  await page.clock.fastForward("09:00")
  await page.clock.fastForward("02:00")

  await expect.poll(() => frame.url()).not.toBe(first)
  expect(new URL(frame.url()).searchParams.get("id")).toBe(id)
  expect(asked).toBe(2)
  await toggle(page, "Hero: Before").click()
  await field(page, "Heading").fill("After")
  await expect(headings(page)).toHaveText("After")
  await expectSame()
})

test("the preview comes back after a lost connection that outlasts its token", async ({
  page,
  create,
}) => {
  const id = await create([hero("Before")])
  // It runs out soon, but not before the page was shown with it.
  const lifetime = 15_000
  const token = tokenFor(id, lifetime)
  const end = Date.now() + lifetime
  let isLost = false
  let refused = 0
  await page.route(TOKENS, async (route) => {
    if (isLost) {
      refused++
      await route.abort()
    } else {
      await route.fulfill({ json: { token, expires_at: "" } })
    }
  })
  await page.clock.install()
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText("Before")
  const expectSame = await markPreview(page)

  isLost = true
  await page.clock.fastForward("16:00")
  await expect.poll(() => refused).toBeGreaterThan(1)
  await page.waitForTimeout(Math.max(0, end - Date.now()) + 100)
  await toggle(page, "Hero: Before").click()
  await field(page, "Heading").fill("After")
  await expect(progress(page)).toHaveText("Saved")
  await expect(
    preview(page).getByText("This preview has expired.")
  ).toBeVisible()

  await page.unroute(TOKENS)
  await expect(headings(page)).toHaveText("After")
  await expectSame()
})

test("the preview opens in a new tab, with a token of its own", async ({
  page,
  context,
  storefront,
  create,
}) => {
  const id = await create([hero("Hello")])
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText("Hello")
  const inFrame = new URL((await frameOf(page)).url())

  const [opened] = await Promise.all([
    context.waitForEvent("page"),
    button(page, "Open preview in a new tab").click(),
  ])
  await expect(opened.getByRole("heading")).toHaveText("Hello")
  const address = new URL(opened.url())
  expect(address.origin + address.pathname).toBe(`${storefront}/preview`)
  expect(address.searchParams.get("id")).toBe(id)
  expect(address.searchParams.get("token")).toBeTruthy()
  expect(address.searchParams.get("token")).not.toBe(
    inFrame.searchParams.get("token")
  )
  expect(await opened.evaluate(() => window.opener)).toBeNull()
  await opened.close()

  // Without a token, no empty tab is left behind.
  await page.route(TOKENS, (route) => route.abort())
  const [empty] = await Promise.all([
    context.waitForEvent("page"),
    button(page, "Open preview in a new tab").click(),
  ])
  await expect(page.locator("[data-sonner-toast]")).toContainText(
    "The preview could not be opened"
  )
  await expect.poll(() => empty.isClosed()).toBe(true)
  await expect(editor(page)).toBeVisible()
})

test("a link in the preview does not lead away", async ({ page, create }) => {
  const id = await create([
    hero("Hello", { button_label: "Contact", button_link: "/contact" }),
  ])
  await openAdmin(page, `${PATH}/${id}`)
  const frame = await frameOf(page)
  await expect(headings(page)).toHaveText("Hello")
  const address = frame.url()
  const expectSame = await markPreview(page)

  await preview(page).getByRole("link", { name: "Contact" }).click()
  // What the storefront's own code tries is refused by the frame.
  const isRefused = await frame.evaluate(() => {
    try {
      window.top!.location.href = "/contact"
      return false
    } catch {
      return true
    }
  })

  expect(isRefused).toBe(true)
  await expectSame()
  expect(frame.url()).toBe(address)
  await expect(page).toHaveURL(`/app${PATH}/${id}`)
  // The editor goes on, also after the click in the frame.
  await toggle(page, "Hero: Hello").click()
  await field(page, "Heading").fill("Hello again")
  await expect(headings(page)).toHaveText("Hello again")
})

test("a storefront that does not answer is told, with what to check", async ({
  page,
  baseURL,
  outlet,
  create,
}) => {
  outlet.isConnected = false
  await setStorefronts(page, outletSite(outlet))
  const id = await create([hero("Hello")])
  await openAdmin(page, `${PATH}/${id}`)

  await expect(
    editor(page).getByRole("heading", { name: "Linen Outlet doesn’t answer" })
  ).toBeVisible()
  const checks = editor(page).locator(".sfs-preview-checks li")
  await expect(checks).toHaveCount(3)
  await expect(checks.first()).toContainText(`${outlet.url}/drafts`)
  await expect(checks.last()).toContainText(baseURL!)
  // What it shows could be anything.
  await expect(frameElement(page)).toBeHidden()
  // The page can be edited as before.
  await expect(alert(page)).toHaveCount(0)
  await field(page, "Title").fill("About")
  await expect(progress(page)).toHaveText("Saved")

  // In a window that is not as high as the text, its start can be scrolled to.
  const size = page.viewportSize()!
  await page.setViewportSize({ ...size, height: 300 })
  const place = await editor(page)
    .locator(".sfs-preview-area .sfs-no-preview")
    .evaluate((element) => {
      element.scrollTop = 0
      const { top } = element.getBoundingClientRect()
      return {
        isCut: element.scrollHeight > element.clientHeight,
        start: element.firstElementChild!.getBoundingClientRect().top - top,
      }
    })
  expect(place.isCut).toBe(true)
  expect(place.start).toBeGreaterThanOrEqual(0)
  await page.setViewportSize(size)

  outlet.isConnected = true
  await button(page, "Reload").click()
  await expect(headings(page)).toHaveText("Outlet")
  await expect(checks).toHaveCount(0)
})

test("only the page in the frame can say that it listens", async ({
  page,
  outlet,
  create,
}) => {
  outlet.isConnected = false
  await setStorefronts(page, outletSite(outlet))
  const id = await create([hero("Hello")])
  await openAdmin(page, `${PATH}/${id}`)
  const frame = await frameOf(page)
  await frame.waitForLoadState()
  const address = frame.url()

  // After the editor's own listener, so the editor has had what is counted.
  await page.evaluate(() => {
    document.body.dataset.received = "0"
    window.addEventListener("message", ({ data }) => {
      if (data?.source === "storefront-studio") {
        const count = Number(document.body.dataset.received) + 1
        document.body.dataset.received = String(count)
      }
    })
  })
  const expectUnanswered = async (received: number) => {
    await expect(page.locator("body")).toHaveAttribute(
      "data-received",
      String(received)
    )
    await page.waitForTimeout(100)
    await expect(frameElement(page)).toHaveAttribute("data-ready", "false")
  }

  // The admin's own window.
  await page.evaluate((message) => window.postMessage(message, "*"), READY)
  await expectUnanswered(1)

  // The storefront's origin, but another frame.
  await page.evaluate(async (src) => {
    const other = document.createElement("iframe")
    other.name = "other"
    other.src = src
    await new Promise((done) => {
      other.onload = done
      document.body.append(other)
    })
  }, `${outlet.url}/other`)
  const post = (message: object) => window.parent.postMessage(message, "*")
  await page.frame({ name: "other" })!.evaluate(post, READY)
  await expectUnanswered(2)

  // The right frame, but another page in it.
  await frame.goto("data:text/html,<p>Elsewhere</p>")
  await frame.evaluate(post, READY)
  await expectUnanswered(3)

  await frame.goto(address)
  await frame.evaluate(post, READY)
  await expect(frameElement(page)).toHaveAttribute("data-ready", "true")
})

test("a storefront that reloads for each message does not do so forever", async ({
  page,
  outlet,
  create,
}) => {
  outlet.isReloading = true
  await setStorefronts(page, outletSite(outlet))
  const id = await create([hero("Hello")])
  await openAdmin(page, `${PATH}/${id}`)
  await expect(headings(page)).toHaveText("Outlet")
  expect(outlet.loads).toBe(1)

  // It is told of the save, and then as often as its `ready` is answered.
  await field(page, "Title").fill("About")
  await expect.poll(() => outlet.loads).toBe(5)
  await page.waitForTimeout(1_000)
  expect(outlet.loads).toBe(5)

  // It is still told of the next one.
  await field(page, "Title").fill("Contact")
  await expect.poll(() => outlet.loads).toBe(6)
  await expect(headings(page)).toHaveText("Outlet")
})

test("a preview without a token is told, and comes by itself", async ({
  page,
  create,
}) => {
  await page.route(TOKENS, (route) => route.abort())
  const id = await create([hero("Hello")])
  await openAdmin(page, `${PATH}/${id}`)

  await expect(
    editor(page).getByRole("heading", {
      name: "The preview could not be loaded",
    })
  ).toBeVisible()
  await expect(editor(page)).toContainText("Check your connection")

  await page.unroute(TOKENS)
  await expect(headings(page)).toHaveText("Hello")
})

test("without a storefront, it is explained how to set one up", async ({
  page,
  baseURL,
  create,
}) => {
  await setStorefronts(page)
  const id = await create([hero("Hello")])
  await openAdmin(page, `${PATH}/${id}`)
  await expect(
    editor(page).getByRole("heading", { name: "No preview yet" })
  ).toBeVisible()
  await expect(frameElement(page)).toHaveCount(0)
  // Changes can be undone without one.
  await expect(
    editor(page).locator(".sfs-preview-bar").getByRole("button")
  ).toHaveCount(2)
  await expect(button(page, "Undo")).toBeVisible()
  await expect(button(page, "Redo")).toBeVisible()

  const open = button(page, "How to set up the preview")
  await open.click()
  const drawer = page.getByRole("dialog", { name: "Set up the preview" })
  await expect(drawer.getByRole("listitem")).toHaveCount(4)
  await expect(drawer).toContainText("storefronts: [")
  await expect(drawer).toContainText("/store/content/preview/:id")
  for (const header of [
    `Content-Security-Policy: frame-ancestors ${baseURL}`,
    "Referrer-Policy: no-referrer",
    "X-Robots-Tag: noindex",
    "Cache-Control: no-store",
  ]) {
    await expect(drawer).toContainText(header)
  }
  await expect(drawer).toContainText(`adminUrl="${baseURL}"`)
  await page.keyboard.press("Escape")
  await expect(drawer).toBeHidden()
  await expect(open).toBeFocused()

  await button(page, "Publish").click()
  await expectLive(page, "About us")
})

test("a new page has a preview once it has a block", async ({ page }) => {
  await openAdmin(page, `${PATH}/create`)
  await expect(noBlocks(page)).toBeVisible()
  await expect(frameElement(page)).toHaveCount(0)
  await expect(addressBar(page)).toHaveText("")
  await expect(button(page, "Open preview in a new tab")).toBeDisabled()
  await button(page, "Reload preview").hover()
  await expect(page.getByRole("tooltip")).toHaveText("The page is not saved yet")

  await field(page, "Title").pressSequentially("Contact")
  await expect(addressBar(page)).toContainText("/contact")
  await expect(button(page, "Reload preview")).toBeEnabled()
  // Stored and connected, but there is nothing to see yet.
  await expect(frameElement(page)).toHaveAttribute("data-ready", "true")
  await expect(noBlocks(page)).toBeVisible()
  await expect(frameElement(page)).toBeHidden()
  const expectSame = await markPreview(page)
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "Hero" })
    .click()
  await expect(field(page, "Heading")).toBeFocused()
  await page.keyboard.type("Write to us")

  await expect(headings(page)).toHaveText("Write to us")
  await expect(headings(page)).toBeVisible()
  await expect(noBlocks(page)).toHaveCount(0)
  await expect(field(page, "Heading")).toBeFocused()

  // Without its last block, it is as before, and the next one is there at once.
  await editor(page)
    .getByRole("button", { name: "Hero: Write to us actions" })
    .click()
  await page.getByRole("menuitem", { name: "Remove" }).click()
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(noBlocks(page)).toBeVisible()
  await expect(frameElement(page)).toBeHidden()
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "Hero" })
    .click()
  await expect(field(page, "Heading")).toBeFocused()
  await page.keyboard.type("Call us")
  await expect(headings(page)).toHaveText("Call us")
  await expect(headings(page)).toBeVisible()
  await expectSame()
})

test("a page without blocks still says that the storefront does not answer", async ({
  page,
  outlet,
  create,
}) => {
  outlet.isConnected = false
  await setStorefronts(page, outletSite(outlet))
  const id = await create([])
  await openAdmin(page, `${PATH}/${id}`)
  await expect(noBlocks(page)).toBeVisible()

  await expect(
    editor(page).getByRole("heading", { name: "Linen Outlet doesn’t answer" })
  ).toBeVisible()
  await expect(noBlocks(page)).toHaveCount(0)

  outlet.isConnected = true
  await button(page, "Reload").click()
  await expect(noBlocks(page)).toBeVisible()
  await expect(frameElement(page)).toHaveAttribute("data-ready", "true")
})

test("on a phone, the preview of a page without blocks says so", async ({
  page,
  create,
}) => {
  const id = await create([])
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${id}`)
  await expect(field(page, "Title")).toHaveValue("About us")
  await expect(noBlocks(page)).toBeHidden()

  await tab(page, "Preview").click()

  await expect(noBlocks(page)).toBeVisible()
  await expect(frameElement(page)).toHaveAttribute("data-ready", "true")
  // It takes the place of the storefront, which is not left behind it.
  await expect(frameElement(page)).toBeHidden()
  const box = (await noBlocks(page).boundingBox())!
  expect(box.x).toBe(12)
  expect(box.width).toBe(PHONE.width - 24)
})

test("on a phone, editing and preview are two tabs that lose nothing", async ({
  page,
  storefront,
  outlet,
  create,
}) => {
  await setStorefronts(
    page,
    ...[
      { name: "Baltic Linen", url: storefront, preview_path: "/preview" },
      { name: "Linen Outlet", url: outlet.url, preview_path: "/drafts" },
    ].map((site) => ({ ...site, sales_channel_ids: null }))
  )
  const id = await create([hero("Before"), longText()], { title: "" })
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${id}`)
  await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true")
  await expect(frameElement(page)).toBeHidden()

  await toggle(page, "Hero: Before").click()
  await field(page, "Heading").fill("After")
  await tab(page, "Preview").click()
  await expect(field(page, "Heading")).toBeHidden()
  await expect(headings(page)).toHaveText("After")
  const expectSame = await markPreview(page)
  const frame = await frameOf(page)
  await preview(page).getByText("Line 59").scrollIntoViewIfNeeded()
  const scrolled = await frame.evaluate(() => window.scrollY)
  expect(scrolled).toBeGreaterThan(300)

  // All of it fits, and can be hit with a finger.
  await expect(button(page, "Tablet")).toBeHidden()
  await expect(button(page, "Reload preview")).toBeHidden()
  await expect(addressBar(page)).toBeHidden()
  for (const target of [tab(page, "Preview"), selector(page)]) {
    const box = (await target.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
    expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
  }
  expect(await frame.evaluate(() => window.innerWidth)).toBe(PHONE.width - 24)
  expect(
    await editor(page).evaluate(
      ({ scrollWidth, clientWidth }) => scrollWidth > clientWidth
    )
  ).toBe(false)

  await tab(page, "Edit").click()
  await expect(field(page, "Heading")).toHaveValue("After")
  await tab(page, "Preview").click()
  await expect(headings(page)).toHaveText("After")
  await expectSame()
  expect(await frame.evaluate(() => window.scrollY)).toBe(scrolled)

  // Why a publish was refused is in the form.
  await button(page, "Publish").click()
  const problems = editor(page).getByRole("region", { name: /to publish$/ })
  await expect(problems).toBeFocused()
  await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true")

  await tab(page, "Preview").click()
  await selector(page).click()
  await page.getByRole("option", { name: "Linen Outlet" }).click()
  await expect(headings(page)).toHaveText("Outlet")
})
