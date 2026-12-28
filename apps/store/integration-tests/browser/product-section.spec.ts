/** "Storefront description" on Medusa's own page of a product. */
import type { Page } from "@playwright/test"
import {
  describedAs,
  description,
  editLink,
  section,
  test,
  writeButton,
} from "./descriptions"
import {
  addUser,
  answerOf,
  close,
  editor,
  ENTRIES,
  progress,
  tapHeight,
} from "./editor"
import { hero, paragraph, textBlock } from "./preview"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const PRODUCTS = "**/admin/content/products?*"
const DE = "de-DE"
const FR = "fr-FR"
const EDITOR = /\/app\/storefront\/products\/sfentry_\w+$/

const pageOf = (productId: string) => new RegExp(`/app/products/${productId}$`)
/** What stands beside "Blocks", "Translations" or "Edited". */
const value = (page: Page, name: string) =>
  section(page).locator(`dt:text-is("${name}") + dd`)
const rich = (...content: object[]) => JSON.stringify({ type: "doc", content })
const openEditor = async (page: Page) => {
  await editLink(page).click()
  await expect(description(page)).toBeVisible()
}
/** The product's page is there again, and its way to the editor has the focus. */
const expectBack = async (page: Page, productId: string) => {
  await expect(editor(page)).toHaveCount(0)
  await expect(page).toHaveURL(pageOf(productId))
  await expect(editLink(page)).toBeFocused()
}

test("a product without a description says so, and begins one", async ({
  page,
  get,
  makeShirt,
}) => {
  const productId = await makeShirt()
  await openAdmin(page, `/products/${productId}`)
  await expect(section(page)).toHaveText(
    "Storefront descriptionWrite descriptionNone yet. Your storefront shows the plain description above. The first draft starts from it."
  )

  await page.route(`**${ENTRIES}`, (route) => route.abort())
  await writeButton(page).click()
  await expect(
    page.locator("[data-sonner-toast]", {
      hasText: "The description of Linen shirt could not be started",
    })
  ).toContainText("Check your connection and try again.")
  await expect(writeButton(page)).toBeFocused()
  await expect(page).toHaveURL(pageOf(productId))
  expect((await get(ENTRIES)).count).toBe(0)
  await page.unroute(`**${ENTRIES}`)

  await writeButton(page).click()
  await expect(page).toHaveURL(EDITOR)
  await expect(editor(page)).toHaveAccessibleName("Linen shirt")
  await expect(description(page)).toHaveText("Plain linen")
  await description(page).fill("Woven in Riga")
  await expect(progress(page)).toHaveText("Saved")
  await close(page)

  await expectBack(page, productId)
  await expect(section(page).locator(".sfs-text-start")).toHaveText(
    "Woven in Riga"
  )
  await expect(section(page)).toContainText("Draft")
  await expect(value(page, "Blocks")).toHaveText("None")
  await expect(value(page, "Edited")).toHaveText(/^Today, \d\d:\d\d, by you$/)
  // A store with one language has nothing to translate.
  await expect(value(page, "Translations")).toHaveCount(0)
})

test("without Medusa's description either, visitors see none", async ({
  page,
  makeShirt,
}) => {
  const productId = await makeShirt({ description: undefined })
  await openAdmin(page, `/products/${productId}`)
  await expect(section(page)).toContainText(
    "None yet. The plain description above is empty too, so your storefront shows none."
  )

  await writeButton(page).click()
  await expect(description(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expectBack(page, productId)
  await expect(section(page)).toContainText("No text yet.")
})

test.describe("with other languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, FR))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a description is summed up", async ({
    page,
    request,
    describe,
    publish,
  }) => {
    const { id, productId } = await describe({
      fields: {
        description: rich(
          {
            type: "paragraph",
            content: [
              { type: "text", text: "A shirt, " },
              { type: "text", text: "woven in Riga", marks: [{ type: "bold" }] },
              { type: "text", text: " from flax." },
            ],
          },
          {
            type: "bulletList",
            content: ["100% linen", "Shell buttons"].map((text) => ({
              type: "listItem",
              content: [paragraph(text)],
            })),
          }
        ),
      },
      blocks: [hero("One"), textBlock(paragraph("Two")), hero("Three")],
      translations: {
        [DE]: { fields: { description: { value: rich(paragraph("Hemd")) } } },
      },
    })
    await publish(id)
    await openAdmin(page, `/products/${productId}`)

    await expect(section(page)).toContainText("Published")
    await expect(section(page).locator(".sfs-text-start")).toHaveText(
      "A shirt, woven in Riga from flax. 100% linen. Shell buttons"
    )
    await expect(section(page).locator("strong")).toHaveText("woven in Riga")
    await expect(value(page, "Blocks")).toHaveText("Hero (2) and Rich text")
    await expect(value(page, "Edited")).toHaveText(/^Today, \d\d:\d\d, by you$/)
    const mark = value(page, "Translations").getByRole("button")
    await expect(mark).toHaveText("0 of 2 ready")
    await mark.focus()
    await expect(page.getByRole("tooltip")).toContainText("French (France)")

    // Someone else, while this page is open in a window beside theirs.
    await answerOf(
      request.post(`${ENTRIES}/${id}`, {
        data: { revision: 2, ...describedAs("Theirs"), blocks: [] },
        headers: await addUser(request, "Jane", "Doe"),
      })
    )
    await page.evaluate(() => window.dispatchEvent(new Event("focus")))
    await expect(section(page).locator(".sfs-text-start")).toHaveText("Theirs")
    await expect(section(page)).toContainText("Unpublished changes")
    await expect(value(page, "Blocks")).toHaveText("None")
    await expect(value(page, "Edited")).toHaveText(
      /^Today, \d\d:\d\d, by Jane Doe$/
    )
  })
})

test("the editor leads back to where it was opened", async ({
  page,
  describe,
}) => {
  const { id, productId } = await describe(describedAs("Woven"))
  await openAdmin(page, `/products/${productId}`)
  await openEditor(page)
  await description(page).fill("Woven in Riga")
  await expect(progress(page)).toHaveText("Saved")
  await page.keyboard.press("Escape")
  await expectBack(page, productId)
  await expect(section(page)).toContainText("Woven in Riga")

  // Also after a reload, and with what was typed only a moment before.
  await openEditor(page)
  await page.reload()
  await expect(description(page)).toHaveText("Woven in Riga")
  await description(page).fill("Woven by hand")
  await close(page)
  await expectBack(page, productId)
  await expect(section(page)).toContainText("Woven by hand")

  // With the browser's own button.
  await openEditor(page)
  await page.goBack()
  await expectBack(page, productId)

  // From the list it leads to the list, and so does its address on its own.
  await page.goto("/app/storefront/products?q=linen")
  await page.getByRole("link", { name: "Linen shirt" }).click()
  await expect(description(page)).toBeVisible()
  await close(page)
  await expect(page).toHaveURL(/\/storefront\/products\?q=linen$/)
  await page.goto(`/app/storefront/products/${id}`)
  await expect(description(page)).toBeVisible()
  await close(page)
  await expect(page).toHaveURL(/\/storefront\/products$/)
})

test("an answer from before the editor is not taken for the one after it", async ({
  page,
  makeShirt,
}) => {
  const productId = await makeShirt()
  await openAdmin(page, `/products/${productId}`)
  await expect(writeButton(page)).toBeVisible()
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let count = 0
  await page.route(PRODUCTS, async (route) => {
    // The first one is the section's own, once the draft is stored.
    if (count++ > 0) {
      return route.fallback()
    }
    const response = await route.fetch()
    await held
    await route.fulfill({ response })
  })
  await writeButton(page).click()
  await description(page).fill("Woven in Riga")
  await expect(progress(page)).toHaveText("Saved")
  await close(page)
  await expectBack(page, productId)
  await expect(section(page)).toContainText("Woven in Riga")

  release()
  await page.waitForLoadState("networkidle")
  await expect(section(page)).toContainText("Woven in Riga")
  await expect(editLink(page)).toBeFocused()
})

test("the focus stays with what the user has gone on to", async ({
  page,
  describe,
}) => {
  const { productId } = await describe(describedAs("Woven"))
  await openAdmin(page, `/products/${productId}`)
  await openEditor(page)
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route(PRODUCTS, async (route) => {
    await held
    await route.continue()
  })
  await close(page)
  await expect(page).toHaveURL(pageOf(productId))
  await expect(section(page).getByRole("status")).toHaveText(
    "Loading the storefront description"
  )
  const orders = page.getByRole("link", { name: "Orders" })
  await orders.focus()
  answer()
  await expect(editLink(page)).toBeVisible()
  await expect(orders).toBeFocused()
})

test("two tabs that begin at once open the same description", async ({
  page,
  context,
  sql,
  makeShirt,
}) => {
  const productId = await makeShirt()
  await openAdmin(page, `/products/${productId}`)
  await expect(writeButton(page)).toBeVisible()
  const other = await context.newPage()
  await other.goto(`/app/products/${productId}`)
  await expect(writeButton(other)).toBeVisible()

  let count = 0
  let sendBoth = () => {}
  const both = new Promise<void>((resolve) => (sendBoth = resolve))
  await context.route(`**${ENTRIES}`, async (route) => {
    if (++count === 2) {
      sendBoth()
    }
    await both
    await route.continue()
  })
  await writeButton(page).click()
  await writeButton(other).click()
  for (const tab of [page, other]) {
    await expect(description(tab)).toHaveText("Plain linen")
  }
  expect(other.url()).toBe(page.url())
  expect(
    await sql("select id from storefront_studio_entry where record_id = $1", [
      productId,
    ])
  ).toHaveLength(1)

  // Each leads back in its own tab.
  await close(other)
  await expectBack(other, productId)
  await other.close()
})

test("a draft that begins late opens no editor on another page", async ({
  page,
  makeShirt,
}) => {
  const productId = await makeShirt()
  await openAdmin(page, `/products/${productId}`)
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route(`**${ENTRIES}`, async (route) => {
    const response = await route.fetch()
    await held
    await route.fulfill({ response })
  })
  const answered = page.waitForResponse(`**${ENTRIES}`)
  await writeButton(page).click()
  await page.getByRole("link", { name: "Orders" }).click()
  await expect(page).toHaveURL(/\/app\/orders$/)
  answer()
  await answered

  await page.goBack()
  await expect(editLink(page)).toBeVisible()
  await expect(section(page)).toContainText("Plain linen")
  await expect(page).toHaveURL(pageOf(productId))
})

test("a section that cannot be loaded says why, and leaves the page alone", async ({
  page,
  describe,
}) => {
  const { productId } = await describe(describedAs("Woven in Riga"))
  await page.route(PRODUCTS, (route) => route.fulfill({ status: 500, json: {} }))
  await openAdmin(page, `/products/${productId}`)
  const alert = section(page).getByRole("alert")
  await expect(alert).toContainText(
    "The storefront description could not be loaded. Check your connection and try again."
  )
  // Medusa's own part of the page is there.
  await expect(
    page.getByRole("heading", { name: "Linen shirt" })
  ).toBeVisible()
  await expect(writeButton(page)).toHaveCount(0)
  await expect(editLink(page)).toHaveCount(0)

  await page.unroute(PRODUCTS)
  await alert.getByRole("button", { name: "Try again" }).click()
  await expect(section(page)).toContainText("Woven in Riga")
  await expect(editLink(page)).toBeFocused()

  // What is known stays when only reading it again fails.
  let failed = 0
  await page.route(PRODUCTS, async (route) => {
    await route.fulfill({ status: 400, json: { message: "No" } })
    failed++
  })
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect.poll(() => failed).toBeGreaterThan(0)
  await expect(section(page)).toContainText("Woven in Riga")
  await expect(alert).toHaveCount(0)

  // Medusa's roles are a licensed feature, so this is what it would answer.
  await page.unroute(PRODUCTS)
  await page.route(PRODUCTS, (route) =>
    route.fulfill({
      status: 403,
      json: {
        type: "forbidden",
        message: "Insufficient permissions. Required policies: product:read",
      },
    })
  )
  await page.reload()
  await expect(section(page)).toHaveText(
    "Storefront descriptionYour role in Medusa may not see products."
  )
})

for (const isReloaded of [false, true]) {
  const when = isReloaded ? ", also after a reload" : ""
  test(`the editor of a deleted product leads to the list${when}`, async ({
    page,
    get,
    remove,
    describe,
  }) => {
    const { productId } = await describe(describedAs("Woven"))
    await openAdmin(page, `/products/${productId}`)
    await openEditor(page)
    await remove(`/admin/products/${productId}`)
    await expect
      .poll(async () => (await get(ENTRIES)).count, { timeout: 15_000 })
      .toBe(0)
    if (isReloaded) {
      await page.reload()
      await expect(editor(page)).toContainText("This description doesn’t exist")
    } else {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")))
      await expect(editor(page)).toContainText(
        "This product no longer exists in Medusa"
      )
    }
    await close(page)
    await expect(page).toHaveURL(/\/storefront\/products$/)
  })
}

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: PHONE })

  test("it fits, and a finger can hit its button", async ({
    page,
    post,
    describe,
    publish,
  }) => {
    const { id, productId } = await describe(
      describedAs("Woven", {
        blocks: [hero("One"), textBlock(paragraph("Two"))],
      })
    )
    await publish(id)
    await post(`${ENTRIES}/${id}`, {
      revision: 2,
      ...describedAs(`Woven ${"in-Riga-".repeat(60)} ${"by hand ".repeat(60)}`),
    })
    await openAdmin(page, `/products/${productId}`)
    await expect(section(page)).toContainText("Unpublished changes")

    const { x, width } = (await section(page).boundingBox())!
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x + width).toBeLessThanOrEqual(PHONE.width)
    const start = section(page).locator(".sfs-text-start")
    // Three lines, however long the text is.
    expect((await start.boundingBox())!.height).toBe(60)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    expect(await tapHeight(editLink(page))).toBeGreaterThanOrEqual(44)

    await editLink(page).tap()
    await expect(description(page)).toBeVisible()
    await editor(page).getByRole("button", { name: "Close editor" }).tap()
    await expect(page).toHaveURL(pageOf(productId))
    await expect(editLink(page)).toBeVisible()
  })
})
