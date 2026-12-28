/** The editor of a product's description, which is that of a page in most things. */
import type { Page } from "@playwright/test"
import {
  addUser,
  alert,
  answerOf,
  button,
  changesDialog,
  close,
  editor,
  ENTRIES,
  expectLive,
  liveMessage,
  progress,
  prompt,
  publishSummary,
  richText,
  summary,
  tab,
  tapHeight,
  toggle,
  watchChanges,
} from "./editor"
import { hero, setStorefronts } from "./preview"
import { test as base } from "./products"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const LIST = "/storefront/products"
const PRODUCTS = "**/admin/content/products?*"
const DE = "de-DE"
const LV = "lv-LV"

type Described = { id: string; productId: string }

const test = base.extend<{
  /** A product in the store's only channel. */
  makeShirt: (more?: object) => Promise<string>
  /** The same with a description, which has this content. */
  describe: (content?: object, product?: object) => Promise<Described>
  publish: (id: string) => Promise<void>
}>({
  makeShirt: async ({ get, makeProducts }, use) => {
    await use(async (more) => {
      const { sales_channels } = await get("/admin/sales-channels")
      const main = sales_channels.find(
        ({ name }: { name: string }) => name === "Default Sales Channel"
      )
      const [id] = await makeProducts({
        title: "Linen shirt",
        handle: "linen-shirt",
        description: "Plain linen",
        sales_channels: [{ id: main.id }],
        ...more,
      })
      return id
    })
  },
  describe: async ({ post, makeShirt }, use) => {
    await use(async (content = {}, product) => {
      const productId = await makeShirt(product)
      const { entry } = await post(ENTRIES, {
        type: "product",
        product_id: productId,
      })
      await post(`${ENTRIES}/${entry.id}`, {
        revision: entry.draft.revision,
        ...content,
      })
      return { id: entry.id, productId }
    })
  },
  publish: async ({ get, post }, use) => {
    await use(async (id) => {
      const { revision } = (await get(`${ENTRIES}/${id}`)).entry.draft
      await post(`${ENTRIES}/${id}/publish`, { revision })
    })
  },
})

const describedAs = (text: string, more: object = {}) => ({
  fields: { description: richText(text) },
  ...more,
})

const description = (page: Page) =>
  editor(page).getByRole("textbox", { name: "Description", exact: true })
/** What the form says of the product itself. */
const box = (page: Page) => editor(page).locator(".sfs-described-product")
const frame = (page: Page) => editor(page).frameLocator("iframe")
const address = (page: Page) => editor(page).locator(".sfs-preview-address")
const publishButton = (page: Page) => button(page, "Publish")
const part = (page: Page, name: string | RegExp) =>
  summary(page).getByRole("region", { name })
const lines = (page: Page) => part(page, /^Changes/).getByRole("listitem")
const languageSwitch = (page: Page, name: string) =>
  part(page, "Languages").getByRole("switch", { name, exact: true })
const actions = (page: Page) =>
  page.getByRole("button", { name: "Actions for Linen shirt", exact: true })
const site = () => process.env.BROWSER_TEST_STOREFRONT_URL!

async function open(page: Page, id: string) {
  await openAdmin(page, `${LIST}/${id}`)
  await expect(description(page)).toBeVisible()
}

async function chooseLanguage(page: Page, name: string | RegExp) {
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name }).click()
}

async function addBlock(page: Page, label: string) {
  await button(page, "Add block").click()
  const drawer = page.getByRole("dialog", { name: "Add a block" })
  await drawer.getByRole("button", { name: label }).click()
  await expect(drawer).toBeHidden()
}

test.describe("with other languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a first draft is written from the list, translated and published", async ({
    page,
    context,
    makeShirt,
  }) => {
    const productId = await makeShirt()
    await openAdmin(page, `${LIST}?q=linen`)
    await actions(page).click()
    await page.getByRole("menuitem", { name: "Write description" }).click()

    // The list stays as it was, below the editor.
    await expect(page).toHaveURL(/\/products\/sfentry_\w+\?q=linen$/)
    await expect(page).toHaveTitle("Product description - Medusa")
    await expect(editor(page)).toHaveAccessibleName("Linen shirt")
    await expect(editor(page).getByRole("tab")).toHaveText(["Content", "History"])
    await expect(box(page)).toHaveText(
      "Linen shirt keeps its name, price and photos from Medusa.Open product"
    )
    await expect(
      box(page).getByRole("link", { name: "Open product" })
    ).toHaveAttribute("href", `/app/products/${productId}`)
    // It begins with Medusa's own.
    await expect(description(page)).toHaveText("Plain linen")
    await expect(address(page)).toContainText("/products/linen-shirt")
    await expect(
      frame(page).getByRole("heading", { name: "Linen shirt" })
    ).toBeVisible()

    await description(page).fill("Woven in Riga")
    await expect(frame(page).getByText("Woven in Riga")).toBeVisible()
    await expect(
      editor(page).getByRole("heading", { name: "Blocks below the product" })
    ).toContainText("(optional)")
    await addBlock(page, "Hero")
    await editor(page)
      .getByRole("textbox", { name: "Heading", exact: true })
      .fill("Made to last")
    await expect(
      frame(page).getByRole("heading", { name: "Made to last" })
    ).toBeVisible()

    await chooseLanguage(page, /^German/)
    await expect(editor(page)).toContainText("0 of 2 texts translated")
    await expect(editor(page).getByRole("textbox", { name: "Title" })).toHaveCount(
      0
    )
    await button(page, "Next missing").click()
    await expect(description(page)).toBeFocused()
    await page.keyboard.type("Gewebt in Riga")
    await expect(editor(page)).toContainText("1 of 2 texts translated")
    await expect(frame(page).getByText("Gewebt in Riga")).toBeVisible()
    await expect(progress(page)).toHaveText("Saved")

    await publishButton(page).click()
    await expect(summary(page)).toHaveAccessibleName(
      "Publish the description of Linen shirt"
    )
    await expect(lines(page)).toHaveText([
      /^This description goes live\s*In place of Medusa’s plain one$/,
    ])
    await expect(part(page, "Languages")).toContainText(
      "A language that is off shows Medusa’s plain description."
    )
    await expect(summary(page)).toContainText(
      "Goes live in Default Sales Channel at once."
    )
    // There is no Settings tab, so this is the only place for it.
    await languageSwitch(page, "Latvian").click()
    await publishSummary(page)
    await expectLive(page, "The description of Linen shirt")

    const opened = context.waitForEvent("page")
    await liveMessage(page, "Linen shirt")
      .getByRole("link", { name: "Open on storefront" })
      .click()
    const shop = await opened
    await expect(shop).toHaveURL(`${site()}/products/linen-shirt`)
    for (const [query, text] of [
      ["", "Woven in Riga"],
      [`?locale=${DE}`, "Gewebt in Riga"],
      [`?locale=${LV}`, "Plain linen"],
    ]) {
      await shop.goto(`${site()}/products/linen-shirt${query}`)
      await expect(shop.getByText(text)).toBeVisible()
      await expect(shop.getByRole("heading", { name: "Made to last" })).toHaveCount(
        text === "Plain linen" ? 0 : 1
      )
    }
    await shop.close()

    await close(page)
    await expect(page).toHaveURL(/\/products\?q=linen$/)
    await expect(actions(page)).toBeFocused()
    // The marks for a phone are there too, but hidden.
    await expect(
      page.locator("tbody").getByText("Published").filter({ visible: true })
    ).toHaveCount(1)
    // From now on, its name leads there.
    await page.getByRole("link", { name: "Linen shirt" }).click()
    await expect(description(page)).toHaveText("Woven in Riga")
  })

  test("a language that is off says so, and is one change to undo", async ({
    page,
    describe,
    publish,
    get,
  }) => {
    const { id } = await describe(describedAs("Woven"))
    await publish(id)
    await open(page, id)
    await description(page).fill("Woven in Riga")
    await publishButton(page).click()
    await languageSwitch(page, "German").click()
    await publishSummary(page)
    await expectLive(page, "The description of Linen shirt")
    expect(
      (await get(`${ENTRIES}/${id}`)).entry.draft.translations
    ).toMatchObject({ [DE]: { is_enabled: false } })

    await chooseLanguage(page, /^German/)
    const isOff = editor(page).getByText(
      "This description is off in German, so visitors see Medusa’s plain one there. You can turn it on when you publish."
    )
    await expect(isOff).toBeVisible()

    // Its switch is not here, but the language is where it can be seen.
    await chooseLanguage(page, "Original")
    await button(page, "Undo").click()
    await expect(
      editor(page).getByRole("combobox", { name: "Language" })
    ).toHaveText("German")
    await expect(isOff).toBeHidden()
    await expect(button(page, "Undo")).toBeFocused()
    await publishButton(page).click()
    await expect(languageSwitch(page, "German")).toBeChecked()
    await expect(part(page, /^Changes/)).toContainText(
      "Only the languages below are different."
    )
  })

  test("a language is switched off and on again without another change", async ({
    page,
    describe,
    publish,
    get,
  }) => {
    const { id } = await describe(describedAs("Woven in Riga"))
    await publish(id)
    const draft = async () => (await get(`${ENTRIES}/${id}`)).entry.draft
    const { revision } = await draft()
    const german = `${site()}/products/linen-shirt?locale=${DE}`
    await open(page, id)
    const sent = watchChanges(page)
    const publishNow = summary(page).getByRole("button", {
      name: "Publish",
      exact: true,
    })

    await publishButton(page).click()
    await expect(summary(page)).toContainText(
      "Nothing is different from the live version."
    )
    await expect(publishNow).toBeDisabled()
    await expect(publishNow).toHaveAccessibleDescription(
      "Nothing has changed since the last publish."
    )
    await languageSwitch(page, "German").click()
    await expect(publishNow).toBeEnabled()
    // As it was again.
    await languageSwitch(page, "German").click()
    await expect(publishNow).toBeDisabled()
    await languageSwitch(page, "German").click()
    await summary(page).getByRole("button", { name: "Cancel" }).click()
    await expect(publishButton(page)).toBeFocused()
    expect(sent).toEqual([])
    expect((await draft()).revision).toBe(revision)

    await publishButton(page).click()
    await languageSwitch(page, "German").click()
    await publishNow.click()
    await expectLive(page, "The description of Linen shirt")
    expect((await draft()).translations).toMatchObject({
      [DE]: { is_enabled: false },
    })
    const shop = await page.context().newPage()
    await shop.goto(german)
    await expect(shop.getByText("Plain linen")).toBeVisible()

    await publishButton(page).click()
    await expect(languageSwitch(page, "German")).not.toBeChecked()
    await expect(publishNow).toBeDisabled()
    await languageSwitch(page, "German").click()
    await publishNow.click()
    await expect(summary(page)).toBeHidden()
    await expect
      .poll(async () => (await get(`${ENTRIES}/${id}`)).entry)
      .toMatchObject({
        status: "published",
        draft: { translations: { [DE]: { is_enabled: true } } },
      })
    await shop.goto(german)
    await expect(shop.getByText("Woven in Riga")).toBeVisible()
    await shop.close()
  })
})

test("typing, blocks and their removal can be undone", async ({
  page,
  describe,
  get,
}) => {
  const { id } = await describe(
    describedAs("Woven", { blocks: [hero("Made to last")] })
  )
  await open(page, id)
  await description(page).fill("Woven in Riga")
  await toggle(page, "Hero: Made to last").click()
  await button(page, "Hero: Made to last actions").click()
  await page.getByRole("menuitem", { name: "Remove" }).click()
  await expect(prompt(page)).toContainText(
    "Hero: Made to last is removed from the description, with its translations."
  )
  await prompt(page).getByRole("button", { name: "Remove" }).click()
  await expect(toggle(page, "Hero: Made to last")).toHaveCount(0)
  await expect(progress(page)).toHaveText("Saved")

  await button(page, "Undo").click()
  await expect(toggle(page, "Hero: Made to last")).toBeFocused()
  await button(page, "Undo").click()
  await expect(description(page)).toHaveText("Woven")
  await expect(description(page)).toBeFocused()
  await expect(button(page, "Undo")).toBeDisabled()
  await button(page, "Redo").click()
  await expect(description(page)).toHaveText("Woven in Riga")
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${id}`)).entry
  expect(draft.fields.description).toContain("Woven in Riga")
  expect(draft.blocks).toHaveLength(1)
})

test("the summary lists what is different, the description first", async ({
  page,
  describe,
  publish,
}) => {
  const { id } = await describe(describedAs("Woven"))
  await publish(id)
  await open(page, id)
  await expect(publishButton(page)).toHaveAccessibleDescription(
    "Nothing has changed since the last publish."
  )
  await description(page).fill("Woven in Riga")
  await addBlock(page, "Hero")
  await editor(page)
    .getByRole("textbox", { name: "Heading", exact: true })
    .fill("Made to last")
  await publishButton(page).click()
  await expect(lines(page)).toHaveText([
    /^Description\s*Changed$/,
    /^Hero\s*Added$/,
  ])
  await expect(summary(page)).toContainText(
    "The version that is live now stays in History."
  )
})

test("a refused publish lists the problems, and leads to them", async ({
  page,
  describe,
}) => {
  const { id } = await describe({
    fields: { description: "" },
    blocks: [hero("")],
  })
  await open(page, id)
  await publishButton(page).click()
  await publishSummary(page)

  const problems = editor(page).getByRole("region", {
    name: /^Fix \d things? to publish$/,
  })
  await expect(problems).toBeFocused()
  await expect(problems.getByRole("listitem")).toHaveText([
    "Add description",
    "Hero: add a heading",
  ])
  await problems.getByRole("button", { name: "Add description" }).click()
  await expect(description(page)).toBeFocused()
  await page.keyboard.type("Woven")
  await problems.getByRole("button", { name: /a heading$/ }).click()
  await page.keyboard.type("Made to last")
  await expect(problems).toHaveCount(0)
  await expect(progress(page)).toHaveText("Saved")
  await publishButton(page).click()
  await publishSummary(page)
  await expectLive(page, "The description of Linen shirt")
})

test("an earlier version is shown on the product's page, and restored", async ({
  page,
  post,
  describe,
  publish,
}) => {
  const { id } = await describe(describedAs("One"))
  await publish(id)
  await post(`${ENTRIES}/${id}`, { revision: 2, ...describedAs("Two") })
  await publish(id)
  await open(page, id)
  await description(page).fill("Three")
  await tab(page, "History").click()
  const versions = editor(page).getByRole("tabpanel").locator("li button")
  await expect(versions).toHaveCount(3)
  await versions.nth(2).click()
  await expect(frame(page).getByText("One", { exact: true })).toBeVisible()
  await expect(address(page)).toContainText("/products/linen-shirt")

  await button(page, "Restore as draft").click()
  await expect(prompt(page)).toContainText("The live description doesn’t change.")
  await prompt(page).getByRole("button", { name: "Replace draft" }).click()
  await expect(tab(page, "Content")).toBeFocused()
  await expect(description(page)).toHaveText("One")
  await expect(frame(page).getByText("One", { exact: true })).toBeVisible()
})

test("a product that is not published says so, and its description can be", async ({
  page,
  post,
  describe,
  get,
}) => {
  const { id, productId } = await describe(describedAs("Woven"), {
    status: "draft",
  })
  await open(page, id)
  await expect(box(page)).toContainText(
    "It isn’t published in Medusa yet, so visitors don’t see it. You can publish its description already. The preview shows only that."
  )
  await expect(frame(page).getByText("Woven")).toBeVisible()
  await expect(
    frame(page).getByRole("heading", { name: "Linen shirt" })
  ).toHaveCount(0)

  await publishButton(page).click()
  await expect(summary(page)).toContainText(
    "The product isn’t published in Medusa. Visitors see the description once it is."
  )
  await expect(summary(page)).not.toContainText("Goes live in")
  await publishSummary(page)
  const message = page.locator("[data-sonner-toast]", {
    hasText: "The description of Linen shirt is published",
  })
  await expect(message).toContainText("Visitors see the description once it is.")
  await expect(
    message.getByRole("button", { name: "Open on storefront" })
  ).toBeDisabled()
  expect((await get(`${ENTRIES}/${id}`)).entry.status).toBe("published")

  // Published in Medusa's own screen, in a window beside this one.
  await post(`/admin/products/${productId}`, { status: "published" })
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(box(page)).not.toContainText("isn’t published")
  await expect(
    frame(page).getByRole("heading", { name: "Linen shirt" })
  ).toBeVisible()
})

test("a product in one channel is previewed only where that is shown", async ({
  page,
  post,
  get,
  describe,
}) => {
  const { sales_channels } = await get("/admin/sales-channels")
  const { sales_channel: outlet } = await post("/admin/sales-channels", {
    name: "Outlet",
  })
  const { id, productId } = await describe(describedAs("Woven"))
  const shop = { url: site(), preview_path: "/preview" }
  await setStorefronts(
    page,
    { ...shop, name: "Outlet shop", sales_channel_ids: [outlet.id] },
    {
      ...shop,
      name: "Main shop",
      sales_channel_ids: [sales_channels[0].id],
      product_path: "/p/:handle",
    }
  )
  await open(page, id)
  await expect(frame(page).getByText("Woven")).toBeVisible()
  await expect(address(page)).toContainText("/p/linen-shirt")
  await expect(
    editor(page).getByRole("combobox", { name: "Storefront to preview" })
  ).toHaveCount(0)

  // Taken out of its only channel, in Medusa.
  await post(`/admin/products/${productId}`, { sales_channels: [] })
  await page.reload()
  await expect(
    editor(page).getByText("No storefront shows this product")
  ).toBeVisible()
  await expect(editor(page)).toContainText(
    "You can change its sales channels in Medusa."
  )
  await publishButton(page).click()
  await expect(summary(page)).toContainText(
    "The product is in no sales channel, so no storefront shows it."
  )
})

test("a product that is deleted meanwhile leaves its texts to copy", async ({
  page,
  remove,
  describe,
  get,
}) => {
  const { id, productId } = await describe(describedAs("Woven"))
  await open(page, id)
  await expect(box(page)).toContainText("keeps its name")
  await remove(`/admin/products/${productId}`)
  // The subscriber that deletes it comes a moment later.
  await expect
    .poll(async () => (await get(ENTRIES)).count, { timeout: 15_000 })
    .toBe(0)

  await description(page).fill("Woven in Riga")
  await expect(alert(page)).toContainText(
    "This description was deleted in the meantime, on its own or with its product. Copy the texts that you want to keep."
  )
  await expect(box(page)).toContainText("This product no longer exists in Medusa")
  await expect(editor(page)).toHaveAccessibleName("Linen shirt")
  await expect(
    editor(page).getByText("This product doesn’t exist")
  ).toBeVisible()
  await alert(page).getByRole("button", { name: "Show unsaved changes" }).click()
  await expect(
    page.getByRole("alertdialog").getByRole("listitem")
  ).toContainText(["Woven in Riga"])
})

test("the id of a page opens no description", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About",
    slug: "about",
  })
  await openAdmin(page, `${LIST}/${entry.id}`)
  await expect(
    editor(page).getByText("This description doesn’t exist")
  ).toBeVisible()
  await editor(page).getByRole("button", { name: "Show all products" }).click()
  await expect(page).toHaveURL(/\/storefront\/products$/)
  await expect(page.locator(":focus")).toHaveText("Product descriptions")
})

test("someone else's save opens the dialog, and theirs can be loaded", async ({
  page,
  request,
  describe,
}) => {
  const { id } = await describe(describedAs("Woven"))
  await open(page, id)
  await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      data: { revision: 2, ...describedAs("Theirs") },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )
  await description(page).fill("Mine")
  await expect(changesDialog(page)).toHaveAccessibleName(
    "Jane Doe saved this description while you were editing"
  )
  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /^Description\s*Mine/,
  ])
  await changesDialog(page)
    .getByRole("button", { name: "Load Jane Doe’s version" })
    .click()
  await expect(description(page)).toHaveText("Theirs")
})

test("without its product or a storefront, it is edited and published", async ({
  page,
  describe,
}) => {
  const { id } = await describe(describedAs("Woven"))
  // Medusa's roles are a licensed feature, so this is what it would answer.
  await page.route(PRODUCTS, (route) =>
    route.fulfill({ status: 403, json: { type: "forbidden", message: "No" } })
  )
  await open(page, id)
  await expect(editor(page)).toHaveAccessibleName("Product description")
  await expect(box(page)).toContainText("Your role in Medusa may not see products")
  await expect(editor(page).getByText("There is no preview")).toBeVisible()

  await page.unroute(PRODUCTS)
  await page.route(PRODUCTS, (route) => route.fulfill({ status: 500, json: {} }))
  await setStorefronts(page)
  await page.reload()
  await expect(box(page)).toContainText(
    "The product could not be loaded from Medusa."
  )
  await expect(editor(page).getByText("No preview yet")).toBeVisible()
  await description(page).fill("Woven in Riga")
  await publishButton(page).click()
  await expect(summary(page)).toHaveAccessibleName("Publish this description")
  await expect(summary(page)).toContainText(
    "Goes live at once in all of the product’s sales channels."
  )
  await summary(page).getByRole("button", { name: "Cancel" }).click()

  await page.unroute(PRODUCTS)
  await box(page).getByRole("button", { name: "Try again" }).click()
  await expect(editor(page)).toHaveAccessibleName("Linen shirt")
  await publishButton(page).click()
  await publishSummary(page)
  await expectLive(page, "The description of Linen shirt")
  await expect(liveMessage(page, "Linen shirt")).toContainText(
    "No storefront is set up."
  )
})

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: PHONE })

  test("it fits, and a finger can hit all of it", async ({
    page,
    describe,
  }) => {
    const { id } = await describe(
      describedAs("Woven", { blocks: [hero("Made to last")] }),
      { title: `Linen shirt ${"long ".repeat(20)}`.trim(), status: "draft" }
    )
    const sent = watchChanges(page)
    await openAdmin(page, LIST)
    // All of the row opens it, not only the name.
    const row = page.getByRole("row").filter({ hasText: "Linen shirt" })
    const picture = (await row.locator(".sfs-product-picture").boundingBox())!
    await page.touchscreen.tap(picture.x + 5, picture.y + 5)
    await expect(page).toHaveURL(new RegExp(`/products/${id}$`))
    await expect(description(page)).toBeVisible()
    expect(sent).toEqual([])

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    const link = box(page).getByRole("link", { name: "Open product" })
    expect(await tapHeight(link)).toBeGreaterThanOrEqual(44)
    const { x, width } = (await box(page).boundingBox())!
    expect(x + width).toBeLessThanOrEqual(PHONE.width)

    await description(page).fill("Woven in Riga")
    await tab(page, "Preview").tap()
    await expect(frame(page).getByText("Woven in Riga")).toBeVisible()
    await tab(page, "Edit").tap()
    await toggle(page, "Hero: Made to last").tap()
    await expect(
      editor(page).getByRole("textbox", { name: "Heading", exact: true })
    ).toHaveValue("Made to last")
  })
})
