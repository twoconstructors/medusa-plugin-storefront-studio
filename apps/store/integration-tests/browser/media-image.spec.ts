import type { APIRequestContext, Page, Route } from "@playwright/test"
import { closeX } from "./editor"
import { expect, openAdmin, PHONE, setLocales, signIn, test } from "./test"

const PATH = "/storefront/media"
const IMAGES = "/admin/content/images"
const ENTRIES = "/admin/content/entries"
const DE = "de-DE"
const LV = "lv-LV"

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

/** Adds an image without the browser, and gives back its id. */
async function store(
  request: APIRequestContext,
  name: string,
  texts: { alt?: string; translations?: Record<string, string> } = {}
): Promise<string> {
  const headers = await signIn(request)
  const answer = await request.post(IMAGES, {
    headers,
    multipart: { file: { name, mimeType: "image/png", buffer: PNG } },
  })
  expect(answer.ok(), await answer.text()).toBe(true)
  const { id } = (await answer.json()).image
  if (Object.keys(texts).length > 0) {
    const saved = await request.post(`${IMAGES}/${id}`, { headers, data: texts })
    expect(saved.ok(), await saved.text()).toBe(true)
  }
  return id
}

/** A page that uses the image, as the API takes it. */
const pageWith = (title: string, slug: string, seo_image: string) => ({
  type: "page",
  title,
  slug,
  fields: { seo_image },
})

const drawer = (page: Page, name = "shirt.png") =>
  page.getByRole("dialog", { name, exact: true })
const field = (page: Page, name: string) => drawer(page).getByLabel(name)
const button = (page: Page, name: string) =>
  drawer(page).getByRole("button", { name, exact: true })
const tile = (page: Page, name = "shirt.png") =>
  page.getByRole("list", { name: "Images" }).getByRole("link", { name })
const names = (page: Page) => page.locator(".sfs-image [title]")
const prompt = (page: Page) => page.getByRole("alertdialog")
const language = (page: Page) =>
  drawer(page).getByRole("combobox", { name: "Language" })
const message = (page: Page, text: string) =>
  page.locator("[data-sonner-toast]", { hasText: text })

async function choose(page: Page, name: string) {
  await language(page).click()
  await page.getByRole("option", { name, exact: true }).click()
}

/** What the browser sends to change images. */
function watchSaves(page: Page): unknown[] {
  const sent: unknown[] = []
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes(`${IMAGES}/`)) {
      sent.push(request.postDataJSON())
    }
  })
  return sent
}

// Also after a test that failed.
test.afterEach(({ get, post }) => setLocales(get, post))

test("a new name and alt text are saved, and nothing else is sent", async ({
  page,
  request,
  get,
}) => {
  const id = await store(request, "shirt.png")
  await store(request, "towel.png")
  const sent = watchSaves(page)
  await openAdmin(page, `${PATH}?order=name`)
  await tile(page).click()

  await expect(page).toHaveURL(new RegExp(`/media/${id}\\?order=name$`))
  await expect(drawer(page)).toContainText("1 × 1, 70 bytes")
  await expect(drawer(page)).toContainText(/Uploaded\d+ \w+ \d{4}, by you/)
  await expect(drawer(page)).toContainText("Not used anywhere")
  // The store has one language, so there is nothing to choose.
  await expect(field(page, "File name")).toHaveValue("shirt.png")
  await expect(language(page)).toHaveCount(0)

  await field(page, "Alt text").fill("Linen shirt")
  await button(page, "Save").click()

  await expect(message(page, "shirt.png was saved")).toBeVisible()
  await expect(drawer(page)).toBeHidden()
  await expect(page).toHaveURL(/\/media\?order=name$/)
  await expect(tile(page)).toBeFocused()

  // With the keyboard only.
  await page.keyboard.press("Enter")
  await expect(field(page, "Alt text")).toHaveValue("Linen shirt")
  await field(page, "File name").fill("zebra.png")
  await page.keyboard.press("Enter")
  await expect(names(page)).toHaveText(["towel.png", "zebra.png"])
  await expect(tile(page, "zebra.png")).toBeFocused()

  expect(sent).toEqual([{ alt: "Linen shirt" }, { name: "zebra.png" }])
  const { image } = await get(`${IMAGES}/${id}`)
  expect(image).toMatchObject({ name: "zebra.png", alt: "Linen shirt" })

  // Without a change, there is nothing to send.
  await tile(page, "zebra.png").click()
  await drawer(page, "zebra.png").getByRole("button", { name: "Save" }).click()
  await expect(drawer(page, "zebra.png")).toBeHidden()
  expect(sent).toHaveLength(2)
})

test("a name that is refused is marked at its field", async ({
  page,
  request,
}) => {
  const id = await store(request, "shirt.png")
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "File name").fill(" ")
  await button(page, "Save").click()

  await expect(drawer(page)).toContainText("Add a file name")
  await expect(field(page, "File name")).toBeFocused()
  await expect(field(page, "File name")).toHaveAttribute("aria-invalid", "true")

  await field(page, "File name").fill("a".repeat(256))
  await expect(drawer(page)).not.toContainText("Add a file name")
  await button(page, "Save").click()
  await expect(drawer(page)).toContainText("can have up to 255 characters")
})

test.describe("in a store with languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE, LV))

  test("a translation is added, changed and removed", async ({
    page,
    request,
    get,
  }) => {
    const id = await store(request, "shirt.png", { alt: "Linen shirt" })
    const translations = async () =>
      (await get(`${IMAGES}/${id}`)).image.translations
    const sent = watchSaves(page)
    await openAdmin(page, PATH)
    await tile(page).click()
    await expect(language(page)).toHaveText("Original (English)")

    await choose(page, "Latvian")
    await expect(language(page)).toHaveText("Latvian")
    await expect(drawer(page)).toContainText("English: Linen shirt")
    await expect(field(page, "Alt text")).toHaveValue("")
    // What only the original has.
    await expect(field(page, "File name")).toHaveCount(0)
    await expect(drawer(page)).not.toContainText("Used in")
    await expect(button(page, "Delete")).toHaveCount(0)
    await field(page, "Alt text").fill("Lina krekls")
    await button(page, "Save").click()
    await expect(drawer(page)).toBeHidden()
    expect(await translations()).toEqual({ [DE]: "", [LV]: "Lina krekls" })

    await tile(page).click()
    await expect(field(page, "Alt text")).toHaveValue("Linen shirt")
    await choose(page, "Latvian")
    await expect(field(page, "Alt text")).toHaveValue("Lina krekls")
    await field(page, "Alt text").fill("Krekls")
    await button(page, "Save").click()
    await expect(drawer(page)).toBeHidden()
    expect(await translations()).toEqual({ [DE]: "", [LV]: "Krekls" })

    await tile(page).click()
    await choose(page, "Latvian")
    await field(page, "Alt text").fill("")
    await button(page, "Save").click()
    await expect(drawer(page)).toBeHidden()
    expect(await translations()).toEqual({ [DE]: "", [LV]: "" })
    expect(sent).toEqual([
      { translations: { [LV]: "Lina krekls" } },
      { translations: { [LV]: "Krekls" } },
      { translations: { [LV]: "" } },
    ])
  })

  test("another language asks before it drops what is not saved", async ({
    page,
    request,
    get,
  }) => {
    const id = await store(request, "shirt.png", { alt: "Linen shirt" })
    await openAdmin(page, `${PATH}/${id}`)
    await choose(page, "German")
    await expect(prompt(page)).toHaveCount(0)
    await expect(drawer(page)).toContainText("English: Linen shirt")
    await field(page, "Alt text").fill("Leinenhemd")

    await choose(page, "Original (English)")
    await expect(prompt(page)).toContainText("Change language without saving?")
    await prompt(page).getByRole("button", { name: "Keep editing" }).click()
    await expect(language(page)).toHaveText("German")
    await expect(language(page)).toBeFocused()
    await expect(field(page, "Alt text")).toHaveValue("Leinenhemd")

    await choose(page, "Latvian")
    await prompt(page)
      .getByRole("button", { name: "Change without saving" })
      .click()
    await expect(language(page)).toHaveText("Latvian")
    await expect(language(page)).toBeFocused()
    await expect(field(page, "Alt text")).toHaveValue("")
    await choose(page, "German")
    await expect(prompt(page)).toHaveCount(0)
    await expect(field(page, "Alt text")).toHaveValue("")
    expect((await get(`${IMAGES}/${id}`)).image.translations[DE]).toBe("")
  })

  test("languages that are loaded again leave what was typed", async ({
    page,
    request,
  }) => {
    const id = await store(request, "shirt.png")
    let isBroken = true
    let answer = () => {}
    await page.route("**/admin/content/languages", async (route) => {
      if (isBroken) {
        return route.fulfill({ status: 500, json: {} })
      }
      await new Promise<void>((resolve) => (answer = resolve))
      await route.continue()
    })
    await openAdmin(page, `${PATH}/${id}`)
    await field(page, "Alt text").fill("Linen")
    isBroken = false
    const again = page.waitForRequest("**/admin/content/languages")
    await button(page, "Load languages").click()
    await again
    await expect(button(page, "Load languages")).toBeDisabled()
    await expect(field(page, "Alt text")).toHaveValue("Linen")
    answer()
    await expect(language(page)).toHaveText("Original (English)")
    await expect(field(page, "Alt text")).toHaveValue("Linen")
  })

  test("while a save runs, neither the language nor Delete can be used", async ({
    page,
    request,
    get,
  }) => {
    const id = await store(request, "shirt.png")
    let answer = () => {}
    await page.route(`**${IMAGES}/${id}`, async (route) => {
      if (route.request().method() === "POST") {
        await new Promise<void>((resolve) => (answer = resolve))
      }
      await route.fallback()
    })
    await openAdmin(page, `${PATH}/${id}`)
    await field(page, "Alt text").fill("Linen")
    await expect(language(page)).toBeEnabled()
    await expect(button(page, "Delete")).not.toHaveClass(/sfs-action/)
    const sent = page.waitForRequest((request) => request.method() === "POST")
    await field(page, "Alt text").press("Enter")
    await sent

    await expect(language(page)).toBeDisabled()
    await language(page).click({ force: true })
    await expect(page.getByRole("option")).toHaveCount(0)
    await expect(button(page, "Delete")).toHaveAttribute("aria-disabled", "true")
    await expect(button(page, "Delete")).toHaveClass(/sfs-action/)

    answer()
    await expect(message(page, "shirt.png was saved")).toBeVisible()
    await expect(drawer(page)).toBeHidden()
    expect((await get(`${IMAGES}/${id}`)).image.alt).toBe("Linen")
  })
})

test("leaving asks before it drops what is not saved", async ({
  page,
  request,
}) => {
  const id = await store(request, "shirt.png")
  await openAdmin(page, PATH)
  await tile(page).click()
  await field(page, "Alt text").fill("Linen")

  const ways = [
    () => page.keyboard.press("Escape"),
    () => button(page, "Cancel").click(),
    () => closeX(drawer(page)).click(),
    () => page.goBack(),
  ]
  for (const leave of ways) {
    await leave()
    await expect(prompt(page)).toContainText("Leave without saving?")
    await prompt(page).getByRole("button", { name: "Keep editing" }).click()
    await expect(prompt(page)).toBeHidden()
    await expect(page).toHaveURL(new RegExp(`/media/${id}$`))
    await expect(field(page, "Alt text")).toHaveValue("Linen")
  }

  const asked = page.waitForEvent("dialog")
  await page.close({ runBeforeUnload: true })
  await (await asked).dismiss()

  await page.keyboard.press("Escape")
  await prompt(page)
    .getByRole("button", { name: "Leave without saving" })
    .click()
  await expect(drawer(page)).toBeHidden()
  await expect(tile(page)).toBeFocused()
  await tile(page).click()
  await expect(field(page, "Alt text")).toHaveValue("")
  // Nothing was changed, so nothing is asked.
  await page.keyboard.press("Escape")
  await expect(drawer(page)).toBeHidden()
})

test("the pages that use an image are links, and it cannot be deleted", async ({
  page,
  request,
  post,
}) => {
  const id = await store(request, "shirt.png")
  await post(ENTRIES, pageWith("Home", "home", id))
  await openAdmin(page, PATH)
  await expect(tile(page)).toContainText("Used in 1")
  await tile(page).click()

  await expect(button(page, "Delete")).toHaveAttribute("aria-disabled", "true")
  await expect(button(page, "Delete")).toHaveAccessibleDescription(
    "In use, so it can’t be deleted"
  )
  // Playwright would wait until it can be used.
  await button(page, "Delete").click({ force: true })
  await expect(prompt(page)).toHaveCount(0)

  await field(page, "Alt text").fill("Linen")
  const link = drawer(page).getByRole("link", { name: "Home Page" })
  await link.click()
  await expect(prompt(page)).toContainText("Leave without saving?")
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  await expect(link).toBeFocused()
  await field(page, "Alt text").fill("")
  await link.click()
  await expect(page).toHaveURL(/\/app\/storefront\/pages\/sfentry_\w+$/)
  await expect(
    page.getByRole("dialog").getByRole("textbox", { name: "Title" }).first()
  ).toHaveValue("Home")
})

test("a product's description that uses an image opens in its own editor", async ({
  page,
  request,
  post,
}) => {
  const id = await store(request, "shirt.png")
  const { product } = await post("/admin/products", {
    title: "Linen shirt",
    options: [{ title: "Size", values: ["M"] }],
  })
  const { entry } = await post(ENTRIES, {
    type: "product",
    product_id: product.id,
  })
  await post(`${ENTRIES}/${entry.id}`, {
    revision: entry.draft.revision,
    blocks: [{ type: "hero", fields: { heading: "Hello", image: id } }],
  })
  await openAdmin(page, `${PATH}/${id}`)

  await drawer(page).getByRole("link", { name: /^Linen shirt/ }).click()
  await expect(page).toHaveURL(
    new RegExp(`/app/storefront/products/${entry.id}$`)
  )
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Linen shirt")

  const headers = await signIn(request)
  await request.delete(`/admin/products/${product.id}`, { headers })
})

test("site settings that use an image say whose they are, and open there", async ({
  page,
  request,
  post,
  sql,
}) => {
  const id = await store(request, "shirt.png")
  const makeSettings = async (sales_channel_id: string | null) => {
    const { entry } = await post(ENTRIES, { type: "settings", sales_channel_id })
    await post(`${ENTRIES}/${entry.id}`, {
      revision: 1,
      fields: { site_name: "Baltic", logo: id },
    })
    return entry.id as string
  }
  const makeChannel = async (name: string): Promise<string> =>
    (await post("/admin/sales-channels", { name })).sales_channel.id
  await makeSettings(null)
  const own = await makeSettings(await makeChannel("Pop-up shop"))
  const lost = await makeChannel("Lost")
  await makeSettings(lost)
  await sql("update sales_channel set deleted_at = now() where id = $1", [lost])
  await openAdmin(page, `${PATH}/${id}`)

  const links = drawer(page).getByRole("link")
  await expect(links).toHaveCount(3)
  for (const name of [
    "Site settings",
    "Site settings for Pop-up shop",
    "Site settings for a deleted sales channel",
  ]) {
    await expect(links.and(page.getByRole("link", { name, exact: true }))).toBeVisible()
  }
  await expect(
    drawer(page).getByRole("link", { name: "Site settings", exact: true })
  ).toHaveAttribute("href", "/app/storefront/settings")
  await drawer(page).getByRole("link", { name: /Pop-up shop$/ }).click()
  await expect(page).toHaveURL(`/app/storefront/settings/${own}`)
  await expect(page.locator(".sfs-settings")).toContainText("shirt.png")

  // A role that may not see sales channels still finds the way.
  await page.route("**/admin/sales-channels?**", (route) =>
    route.fulfill({
      status: 403,
      json: { type: "forbidden", message: "Forbidden" },
    })
  )
  await page.goto(`/app${PATH}/${id}`)
  await expect(
    drawer(page).getByRole("link", { name: "Site settings for one sales channel" })
  ).toHaveCount(2)
})

test("a sales channel that was just made is not called deleted", async ({
  page,
  request,
  post,
}) => {
  const makeSettings = async (name: string, logo: string) => {
    const { sales_channel } = await post("/admin/sales-channels", { name })
    const { entry } = await post(ENTRIES, {
      type: "settings",
      sales_channel_id: sales_channel.id,
    })
    await post(`${ENTRIES}/${entry.id}`, {
      revision: 1,
      fields: { site_name: "Baltic", logo },
    })
  }
  const towel = await store(request, "towel.png")
  await makeSettings("Pop-up shop", await store(request, "shirt.png"))
  await openAdmin(page, PATH)
  await tile(page).click()
  const link = (image: string) => drawer(page, image).getByRole("link")
  await expect(link("shirt.png")).toHaveText("Site settings for Pop-up shop")
  await page.keyboard.press("Escape")
  await expect(drawer(page)).toBeHidden()

  await makeSettings("Wholesale", towel)
  const held: Route[] = []
  await page.route("**/admin/sales-channels?**", (route) => {
    held.push(route)
  })
  await tile(page, "towel.png").click()
  // The names from before do not have it.
  await expect(link("towel.png")).toHaveText("Site settings for …")
  await expect.poll(() => held.length).toBe(1)
  await held[0]!.continue()
  await expect(link("towel.png")).toHaveText("Site settings for Wholesale")
})

test("an unused image is deleted, and the keyboard goes on", async ({
  page,
  request,
  get,
}) => {
  await store(request, "shirt.png")
  await store(request, "towel.png")
  await openAdmin(page, PATH)
  await tile(page).click()
  await button(page, "Delete").click()

  await expect(prompt(page)).toContainText("Delete shirt.png?")
  await expect(prompt(page)).toContainText(
    "The file is deleted from your store’s file storage for good."
  )
  await expect(prompt(page)).not.toContainText("earlier")
  // The dialog has the drawer's place.
  await expect(page.locator(".sfs-image-form")).toBeHidden()
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(drawer(page)).toBeVisible()
  await expect(button(page, "Delete")).toBeFocused()

  await button(page, "Delete").click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()

  await expect(message(page, "shirt.png was deleted")).toBeVisible()
  await expect(prompt(page)).toBeHidden()
  await expect(page).toHaveURL(/\/media$/)
  await expect(names(page)).toHaveText(["towel.png"])
  await expect(page.getByRole("button", { name: "Upload" })).toBeFocused()
  expect((await get(IMAGES)).count).toBe(1)
})

test("the dialog names the pages whose earlier versions would have a gap", async ({
  page,
  request,
  post,
}) => {
  const [shirt, towel] = [
    await store(request, "shirt.png"),
    await store(request, "towel.png"),
  ]
  /** Publishes a page with each of the images, one after the other. */
  const publish = async (title: string, slug: string, ...images: string[]) => {
    let { entry } = await post(ENTRIES, pageWith(title, slug, images[0]))
    for (const [index, seo_image] of images.entries()) {
      if (index > 0) {
        ;({ entry } = await post(`${ENTRIES}/${entry.id}`, {
          ...pageWith(title, slug, seo_image),
          type: undefined,
          revision: entry.draft.revision,
        }))
      }
      ;({ entry } = await post(`${ENTRIES}/${entry.id}/publish`, {
        revision: entry.draft.revision,
      }))
    }
  }
  await publish("Home", "home", shirt, shirt, towel)
  await openAdmin(page, `${PATH}/${shirt}`)
  await button(page, "Delete").click()
  await expect(prompt(page)).toContainText(
    "2 earlier versions of Home used it. If you restore one, the image will be missing."
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()

  await publish("About us", "about-us", shirt, towel)
  await page.reload()
  await button(page, "Delete").click()
  await expect(prompt(page)).toContainText(
    "Earlier versions of these pages used it: About us, Home."
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()

  // Site settings have no title, so it says whose they are.
  const { sales_channel } = await post("/admin/sales-channels", {
    name: "Pop-up shop",
  })
  const { entry } = await post(ENTRIES, {
    type: "settings",
    sales_channel_id: sales_channel.id,
  })
  for (const [index, logo] of [shirt, towel].entries()) {
    await post(`${ENTRIES}/${entry.id}`, {
      revision: index + 1,
      fields: { site_name: "Baltic", logo },
    })
    await post(`${ENTRIES}/${entry.id}/publish`, { revision: index + 2 })
  }
  await page.reload()
  await button(page, "Delete").click()
  await expect(prompt(page)).toContainText(
    /Earlier versions of these used it: .*Site settings for Pop-up shop/
  )
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(names(page)).toHaveText(["towel.png"])
})

test("a delete that is refused shows who has started to use the image", async ({
  page,
  request,
  post,
}) => {
  const id = await store(request, "shirt.png")
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Alt text").fill("Linen")
  await button(page, "Delete").click()
  await expect(prompt(page)).toBeVisible()
  await post(ENTRIES, pageWith("Home", "home", id))
  await prompt(page).getByRole("button", { name: "Delete" }).click()

  const notice = drawer(page).getByRole("alert")
  await expect(notice).toContainText("Someone has started to use this image")
  await expect(notice).toBeFocused()
  await expect(prompt(page)).toBeHidden()
  await expect(
    drawer(page).getByRole("link", { name: "Home Page" })
  ).toBeVisible()
  await expect(button(page, "Delete")).toHaveAttribute("aria-disabled", "true")
  // What was typed is still there.
  await expect(field(page, "Alt text")).toHaveValue("Linen")

  // It is told once, and does not take the focus from whoever types.
  await field(page, "Alt text").press("End")
  await page.keyboard.type(" shirt")
  await expect(field(page, "Alt text")).toHaveValue("Linen shirt")
  await expect(field(page, "Alt text")).toBeFocused()
  await expect(notice).toHaveCount(0)
})

test("without the names of the types, the form stays as it is", async ({
  page,
  request,
  post,
}) => {
  const id = await store(request, "shirt.png")
  let asked = 0
  await page.route("**/admin/content/definitions", (route) => {
    asked++
    return route.fulfill({ status: 500, json: {} })
  })
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Alt text").fill("Linen")
  await button(page, "Delete").click()
  await post(ENTRIES, pageWith("Home", "home", id))
  const before = asked
  // A refused delete loads everything again, also what failed before.
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(
    drawer(page).getByRole("link", { name: "Home", exact: true })
  ).toBeVisible()
  expect(asked).toBeGreaterThan(before)
  await expect(field(page, "Alt text")).toHaveValue("Linen")
})

test("an image that someone else deleted says so", async ({
  page,
  request,
}) => {
  const id = await store(request, "shirt.png")
  await store(request, "towel.png")
  await openAdmin(page, PATH)
  await tile(page).click()
  await field(page, "Alt text").fill("Linen")
  const headers = await signIn(request)
  await request.delete(`${IMAGES}/${id}`, { headers })
  await button(page, "Save").click()

  const notice = drawer(page).getByRole("alert")
  await expect(notice).toContainText("This image was deleted in the meantime.")
  await expect(notice).toBeFocused()
  // It can be copied, and not changed or saved any more.
  await expect(field(page, "Alt text")).toHaveValue("Linen")
  await expect(field(page, "Alt text")).toHaveAttribute("readonly")
  await expect(button(page, "Save")).toHaveCount(0)
  await expect(names(page)).toHaveText(["towel.png"])
  await drawer(page).getByRole("button", { name: "Close" }).last().click()
  await expect(drawer(page)).toBeHidden()
  await expect(page.getByRole("button", { name: "Upload" })).toBeFocused()

  // An old link to it.
  await page.goto(`/app${PATH}/${id}`)
  await expect(page.getByRole("alert")).toContainText(
    "This image doesn’t exist"
  )
  await page.getByRole("button", { name: "Show all images" }).click()
  await expect(page).toHaveURL(/\/media$/)

  // Deleting one that is gone is no error.
  const other = await store(request, "shirt.png")
  await page.goto(`/app${PATH}/${other}`)
  await button(page, "Delete").click()
  await request.delete(`${IMAGES}/${other}`, { headers })
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(message(page, "shirt.png was deleted")).toBeVisible()
  await expect(names(page)).toHaveText(["towel.png"])
})

test("after a lost answer, it looks whether the save was made", async ({
  page,
  request,
  context,
}) => {
  const id = await store(request, "shirt.png")
  await openAdmin(page, `${PATH}/${id}`)
  const sent = watchSaves(page)

  // Nothing reached the server.
  await field(page, "Alt text").fill("Linen")
  await context.setOffline(true)
  await button(page, "Save").click()
  const notice = drawer(page).getByRole("alert")
  await expect(notice).toContainText("Your changes are not saved.")
  await expect(notice).toContainText("Check your connection")
  await expect(notice).toBeFocused()
  await context.setOffline(false)

  // All of it did, and only the answer is lost.
  await page.route(`**${IMAGES}/${id}`, async (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback()
    }
    await route.fetch()
    await route.abort("connectionreset")
  })
  await button(page, "Save").click()
  await expect(message(page, "shirt.png was saved")).toBeVisible()
  await expect(drawer(page)).toBeHidden()
  expect(sent).toHaveLength(2)
})

test("when nobody knows whether it is saved, it says so and looks again", async ({
  page,
  request,
  get,
}) => {
  const id = await store(request, "shirt.png", { alt: "Shirt" })
  const alt = async () => (await get(`${IMAGES}/${id}`)).image.alt
  await openAdmin(page, PATH)
  const sent = watchSaves(page)
  const notice = drawer(page).getByRole("alert")
  let isLost = false
  await page.route(`**${IMAGES}/${id}`, async (route) => {
    if (!isLost) {
      return route.fallback()
    }
    // The change arrives. Its answer and every other request do not.
    if (route.request().method() === "POST") {
      await route.fetch()
    }
    await route.abort("connectionreset")
  })
  const loseSave = async (text: string) => {
    await tile(page).click()
    await field(page, "Alt text").fill(text)
    isLost = true
    await button(page, "Save").click()
    await expect(notice).toContainText("Your changes may be saved already")
    await expect(notice).toBeFocused()
    expect(await alt()).toBe(text)
  }

  await loseSave("Linen")
  // The next one looks first, and has nothing left to send.
  await button(page, "Save").click()
  await expect(notice).toContainText("Your changes may be saved already")
  isLost = false
  await button(page, "Save").click()
  await expect(message(page, "shirt.png was saved")).toBeVisible()
  await expect(drawer(page)).toBeHidden()
  expect(sent).toEqual([{ alt: "Linen" }])

  // Taking it back looks like no change, but the other text is live.
  await loseSave("Towel")
  await field(page, "Alt text").fill("Linen")
  await button(page, "Cancel").click()
  await expect(prompt(page)).toContainText("your changes may be live already")
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  isLost = false
  await button(page, "Save").click()
  await expect(drawer(page)).toBeHidden()
  expect(sent).toEqual([{ alt: "Linen" }, { alt: "Towel" }, { alt: "Linen" }])
  expect(await alt()).toBe("Linen")
})

test("on a phone, everything fits and is large enough for a finger", async ({
  page,
  request,
  get,
  post,
}) => {
  const name = `${"a-name-without-any-end-".repeat(5)}.png`
  const id = await store(request, name)
  await post(ENTRIES, pageWith("A long title that needs more room", "home", id))
  await setLocales(get, post, LV)
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${id}`)
  const opened = drawer(page, name)
  await expect(opened.getByLabel("File name")).toHaveValue(name)

  const controls = [
    opened.getByRole("combobox", { name: "Language" }),
    opened.getByLabel("File name"),
    opened.getByLabel("Alt text"),
    opened.getByRole("link", { name: "A long title" }),
    opened.getByRole("button", { name: "Delete" }),
    opened.getByRole("button", { name: "Cancel" }),
    opened.getByRole("button", { name: "Save" }),
  ]
  for (const control of controls) {
    // The drawer slides in from the side.
    await expect
      .poll(async () => {
        const { x, width } = (await control.boundingBox())!
        return x >= 0 && x + width <= PHONE.width
      })
      .toBe(true)
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  }
  expect(
    await opened.evaluate((element) => element.scrollWidth - element.clientWidth)
  ).toBe(0)
})
