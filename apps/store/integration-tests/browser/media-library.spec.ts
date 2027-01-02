import type { APIRequestContext, Locator, Page } from "@playwright/test"
import { createUser } from "./editor"
import { expect, fillLogin, openAdmin, PHONE, signIn, test } from "./test"

const PATH = "/storefront/media"
const IMAGES = "/admin/content/images"
const MB = 1024 * 1024

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)
const GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
)
const svg = (inner: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12">${inner}</svg>`
  )

/** A PNG with a comment that brings it to this size in bytes. */
function pngOf(size: number): Buffer {
  const header = 33
  const comment = Buffer.alloc(size - PNG.length)
  comment.writeUInt32BE(comment.length - 12, 0)
  comment.write("tEXt", 4, "latin1")
  return Buffer.concat([PNG.subarray(0, header), comment, PNG.subarray(header)])
}

const fileOf = (name: string, buffer: Buffer = PNG, mimeType = "image/png") => ({
  name,
  mimeType,
  buffer,
})

/** Adds an image without the browser, and gives back its id. */
async function store(
  request: APIRequestContext,
  name: string,
  buffer: Buffer = PNG,
  mimeType?: string
): Promise<string> {
  const answer = await request.post(IMAGES, {
    headers: await signIn(request),
    multipart: { file: fileOf(name, buffer, mimeType) },
  })
  expect(answer.ok(), await answer.text()).toBe(true)
  return (await answer.json()).image.id
}

const drawer = (page: Page) =>
  page.getByRole("dialog", { name: "Upload images" })
const row = (page: Page, name: string) =>
  drawer(page).getByRole("listitem", { name, exact: true })
const drop = (page: Page) =>
  drawer(page).getByRole("button", { name: /^Upload images/ })
const uploadButton = (page: Page) =>
  page.getByRole("button", { name: "Upload", exact: true })
const tiles = (page: Page) =>
  page.getByRole("list", { name: "Images" }).getByRole("listitem")
/** The names in the grid, which is behind the drawer while that is open. */
const names = (page: Page) => page.locator(".sfs-image [title]")
const query = (page: Page) =>
  Object.fromEntries(new URL(page.url()).searchParams)

/** Chooses files in the drawer, which is open. */
const choose = (page: Page, ...files: ReturnType<typeof fileOf>[]) =>
  drawer(page).locator("input[type=file]").setInputFiles(files)

/** Lets files go over an element, and says whether the page took the event. */
async function dropOn(target: Locator, ...fileNames: string[]) {
  return await target.evaluate(
    (element, { fileNames, png }) => {
      const dataTransfer = new DataTransfer()
      const bytes = Uint8Array.from(atob(png), (one) => one.charCodeAt(0))
      for (const name of fileNames) {
        dataTransfer.items.add(new File([bytes], name, { type: "image/png" }))
      }
      const send = (type: string) =>
        element.dispatchEvent(
          new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true })
        )
      send("dragenter")
      send("dragover")
      return !send("drop")
    },
    { fileNames, png: PNG.toString("base64") }
  )
}

/** Counts the uploads that the page sends. */
function countUploads(page: Page): () => number {
  let count = 0
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith(IMAGES)) {
      count++
    }
  })
  return () => count
}

/** In bytes for each second. */
async function limitUploads(page: Page, uploadThroughput: number) {
  const session = await page.context().newCDPSession(page)
  await session.send("Network.enable")
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput,
  })
}

/**
 * Holds the answers to uploads back, after the server has stored the image. Each
 * is then let through or lost.
 */
async function holdAnswers(page: Page) {
  const session = await page.context().newCDPSession(page)
  const held: string[] = []
  session.on("Fetch.requestPaused", ({ requestId, request }) => {
    if (request.method === "POST") {
      held.push(requestId)
    } else {
      void session.send("Fetch.continueRequest", { requestId })
    }
  })
  await session.send("Fetch.enable", {
    patterns: [{ urlPattern: `*${IMAGES}`, requestStage: "Response" }],
  })
  const next = async () => {
    await expect.poll(() => held.length).toBeGreaterThan(0)
    return held.shift()!
  }
  return {
    isHeld: async () => {
      await expect.poll(() => held.length).toBeGreaterThan(0)
    },
    letThrough: async () => {
      await session.send("Fetch.continueRequest", { requestId: await next() })
    },
    lose: async () => {
      await session.send("Fetch.failRequest", {
        requestId: await next(),
        errorReason: "ConnectionClosed",
      })
    },
  }
}

test("a library without images takes the first ones by a click", async ({
  page,
  request,
}) => {
  // The stored address names the port of a development store.
  await page.route("**/static/**", async (route) => {
    const { pathname } = new URL(route.request().url())
    const answer = await request.get(pathname)
    await route.fulfill({
      status: answer.status(),
      contentType: "image/png",
      body: await answer.body(),
    })
  })
  await openAdmin(page, "/storefront/pages")
  await page
    .getByRole("navigation", { name: "Storefront" })
    .getByRole("link", { name: "Media" })
    .click()

  await expect(page).toHaveURL(/\/app\/storefront\/media$/)
  await expect(page).toHaveTitle("Media - Medusa")
  await expect(
    page.getByRole("heading", { name: "No images yet" })
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Add filter" })).toBeHidden()

  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).click()
  await (await chooser).setFiles([fileOf("Linen.png"), fileOf("Wool.png")])

  await expect(row(page, "Linen.png")).toContainText("Added")
  await expect(row(page, "Wool.png")).toContainText("Added")
  await expect(drawer(page).getByRole("status")).toHaveText(
    "2 of 2 images added"
  )
  await drawer(page).getByRole("button", { name: "Done" }).click()
  await expect(drawer(page)).toBeHidden()
  // The button that was used is gone, and this one stands for it.
  await expect(uploadButton(page)).toBeFocused()
  await expect(tiles(page)).toHaveCount(2)
  await expect(tiles(page).first()).toContainText("Not used")
  await expect
    .poll(() =>
      tiles(page)
        .locator("img")
        .evaluateAll((images: HTMLImageElement[]) =>
          images.map(({ naturalWidth }) => naturalWidth)
        )
    )
    .toEqual([1, 1])

  // What is done is not in the list the next time.
  await uploadButton(page).click()
  await expect(drop(page)).toBeFocused()
  await expect(drawer(page).getByRole("listitem")).toHaveCount(0)
  await drawer(page).getByRole("button", { name: "Cancel" }).click()
  await expect(drawer(page)).toBeHidden()
})

test("one bad file does not keep the others out", async ({ page, get }) => {
  await openAdmin(page, PATH)
  // While the list loads, the button is the one that opens the drawer.
  await expect(page.getByText("No images yet")).toBeVisible()
  const uploads = countUploads(page)

  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).click()
  await (
    await chooser
  ).setFiles([
    fileOf("one.png"),
    fileOf("text.png", Buffer.from("no image")),
    fileOf("large.png", pngOf(20 * MB + 1)),
    fileOf("script.svg", svg("<script>1</script>"), "image/svg+xml"),
    fileOf("film.mov", Buffer.from("a film"), "video/quicktime"),
    fileOf("two.gif", GIF, "image/gif"),
    fileOf("three.svg", svg('<path d="M0 0h24v12H0z"/>'), "image/svg+xml"),
  ])

  // Those that can never be added are not waited for.
  await expect(drawer(page).getByRole("status")).toHaveText(
    "3 of 3 images added"
  )
  for (const [name, text] of [
    ["one.png", "Added"],
    ["text.png", "or the file is damaged"],
    ["large.png", "An image can be up to 20 MB."],
    ["script.svg", "not known to be safe"],
    ["film.mov", "Not added. Only images can be uploaded."],
    ["two.gif", "Added"],
    ["three.svg", "Added"],
  ]) {
    await expect(row(page, name!)).toContainText(text!)
  }
  // The one that is too large was not even sent. None of them helps to repeat.
  expect(uploads()).toBe(6)
  await expect(page.getByRole("button", { name: /again$/ })).toHaveCount(0)
  expect((await get(IMAGES)).count).toBe(3)

  // They stay until they are dismissed, also when the drawer was closed.
  await page.keyboard.press("Escape")
  await expect(tiles(page)).toHaveCount(3)
  await expect(page.getByText("4 uploads failed.")).toBeVisible()
  await page.getByRole("button", { name: "Show uploads" }).click()
  await expect(drawer(page).getByRole("listitem")).toHaveCount(4)
  await expect(drawer(page).getByRole("status")).toHaveText("No images added")
  for (const name of ["text.png", "large.png", "script.svg", "film.mov"]) {
    await drawer(page).getByRole("button", { name: `Dismiss ${name}` }).click()
  }
  await expect(drop(page)).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(page.getByText("uploads failed")).toBeHidden()
})

test("an upload shows how far it is, and a cancelled one leaves no image", async ({
  page,
  get,
}) => {
  await openAdmin(page, PATH)
  await expect(page.getByText("No images yet")).toBeVisible()
  // To the end. Without it, a cancelled file could arrive before it is stopped.
  await limitUploads(page, 400 * 1024)
  const uploads = countUploads(page)
  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).click()
  await (
    await chooser
  ).setFiles(
    ["a.png", "b.png", "c.png", "d.png"].map((name) =>
      fileOf(name, pngOf(2 * MB))
    )
  )

  // Three are sent at a time. The browser tells of its requests a moment later.
  await expect(row(page, "d.png")).toContainText("Waiting")
  await expect.poll(uploads).toBe(3)
  const progress = row(page, "a.png").getByRole("progressbar")
  const percent = async () =>
    Number(await progress.getAttribute("aria-valuenow"))
  await expect.poll(percent).toBeGreaterThan(0)
  const before = await percent()
  await expect.poll(percent).toBeGreaterThan(before)
  expect(await percent()).toBeLessThan(100)
  await expect(row(page, "a.png")).toContainText(/\d+%/)

  await drawer(page).getByRole("button", { name: "Cancel a.png" }).click()
  await expect(row(page, "a.png")).toBeHidden()
  // The keyboard has a place, and the next file its turn.
  await expect(
    drawer(page).getByRole("button", { name: "Cancel b.png" })
  ).toBeFocused()
  await expect.poll(uploads).toBe(4)
  await drawer(page).getByRole("button", { name: "Cancel b.png" }).click()
  await drawer(page).getByRole("button", { name: "Cancel c.png" }).click()
  // Each is stopped, or deleted again, when its row goes.
  await expect(row(page, "b.png")).toBeHidden()
  await expect(row(page, "c.png")).toBeHidden()

  // The others were ahead of it, so without their cancel they would be stored.
  await expect(row(page, "d.png")).toContainText("Added")
  const { images } = await get(IMAGES)
  expect(images.map(({ name }: { name: string }) => name)).toEqual(["d.png"])
})

test("one that is cancelled while it is stored is deleted again", async ({
  page,
  get,
}) => {
  await openAdmin(page, PATH)
  await expect(page.getByText("No images yet")).toBeVisible()
  const answers = await holdAnswers(page)
  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).click()
  await (await chooser).setFiles([fileOf("late.png")])
  await answers.isHeld()
  expect((await get(IMAGES)).count).toBe(1)
  await expect(row(page, "late.png")).toContainText("Checking and storing…")

  await drawer(page).getByRole("button", { name: "Cancel late.png" }).click()
  await expect(row(page, "late.png")).toContainText("Cancelling…")
  await answers.letThrough()

  await expect(row(page, "late.png")).toBeHidden()
  expect((await get(IMAGES)).count).toBe(0)
})

test("after a lost answer, an image is sent again only by hand", async ({
  page,
}) => {
  await openAdmin(page, PATH)
  await expect(page.getByText("No images yet")).toBeVisible()
  const answers = await holdAnswers(page)
  const uploads = countUploads(page)
  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).click()
  await (await chooser).setFiles([fileOf("lost.png")])

  await answers.lose()

  await expect(row(page, "lost.png")).toContainText(
    "the image may be in the library already"
  )
  // It is, and the grid behind the drawer shows it.
  await expect(names(page)).toHaveText(["lost.png"])
  // Nothing is left to wait for, so give a second upload the time to appear.
  await page.waitForTimeout(1_000)
  expect(uploads()).toBe(1)

  await drawer(page).getByRole("button", { name: "Send lost.png again" }).click()
  await answers.letThrough()
  await expect(row(page, "lost.png")).toContainText("Added")
  expect(uploads()).toBe(2)
  await expect(names(page)).toHaveText(["lost.png", "lost.png"])
})

test("without a connection, an image is known not to be stored", async ({
  page,
  context,
}) => {
  await openAdmin(page, PATH)
  await page.getByText("No images yet").waitFor()
  await context.setOffline(true)
  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).click()
  await (await chooser).setFiles([fileOf("offline.png")])
  await expect(row(page, "offline.png")).toContainText(
    "Not added. The connection was lost"
  )

  await context.setOffline(false)
  await drawer(page)
    .getByRole("button", { name: "Send offline.png again" })
    .click()

  await expect(row(page, "offline.png")).toContainText("Added")
  await expect(names(page)).toHaveText(["offline.png"])
})

test("files can be dropped on the empty page and in the drawer", async ({
  page,
}) => {
  await openAdmin(page, PATH)
  const empty = page.getByText("Drop images here, or upload them.")
  await expect(empty).toBeVisible()

  // Beside its place, a file does nothing, and does not open in the tab.
  const heading = page.getByRole("heading", { name: "Media", exact: true })
  expect(await dropOn(heading, "missed.png")).toBe(true)
  await expect(drawer(page)).toBeHidden()

  await dropOn(empty, "one.png", "two.png")
  await expect(row(page, "one.png")).toContainText("Added")
  await expect(row(page, "two.png")).toContainText("Added")

  await dropOn(drop(page), "three.png")
  await expect(row(page, "three.png")).toContainText("Added")
  expect(await dropOn(drawer(page).getByRole("heading"), "missed.png")).toBe(
    true
  )
  await expect(drawer(page).getByRole("listitem")).toHaveCount(3)
  await expect(names(page)).toHaveCount(3)
})

test("an upload goes on when the drawer is closed or the page left", async ({
  page,
  request,
}) => {
  await store(request, "first.png")
  await openAdmin(page, PATH)
  await uploadButton(page).click()
  const answers = await holdAnswers(page)
  await choose(page, fileOf("second.png"), fileOf("third.png"))
  await answers.isHeld()

  await page.keyboard.press("Escape")
  await expect(drawer(page)).toBeHidden()
  await expect(uploadButton(page)).toBeFocused()
  const notice = page.getByText("2 images are being uploaded.")
  await expect(notice).toBeVisible()
  await page.getByRole("button", { name: "Show uploads" }).click()
  await expect(row(page, "second.png")).toBeVisible()
  await page.keyboard.press("Escape")

  // On another screen of the admin, too.
  await page.getByRole("link", { name: "Orders" }).click()
  await expect(page).toHaveURL(/\/app\/orders$/)
  await page.goBack()
  await expect(notice).toBeVisible()
  await answers.letThrough()
  await expect(page.getByText("1 image is being uploaded.")).toBeVisible()
  await answers.letThrough()

  await expect(page.getByText("being uploaded")).toBeHidden()
  await expect(names(page)).toHaveCount(3)
})

/** With Medusa's own menu, which does not load the admin again. */
async function signOut(page: Page) {
  await page.getByRole("button", { name: "admin@example.com" }).click()
  await page.getByRole("menuitem", { name: "Log out" }).click()
  await expect(page).toHaveURL(/\/app\/login$/)
}

/** Without a reload, which would empty every list. */
async function goToMedia(page: Page) {
  await page.getByRole("link", { name: "Storefront", exact: true }).click()
  await page
    .getByRole("navigation", { name: "Storefront" })
    .getByRole("link", { name: "Media" })
    .click()
  await expect(names(page).first()).toBeVisible()
}

test("another user neither sees nor sends the files of the one before", async ({
  page,
  request,
}) => {
  await store(request, "first.png")
  const other = await createUser(request, "Bea", "Berg")
  await openAdmin(page, PATH)
  await uploadButton(page).click()
  await holdAnswers(page)
  const uploads = countUploads(page)
  await choose(
    page,
    fileOf("large.png", pngOf(20 * MB + 1)),
    ...["a.png", "b.png", "c.png", "waiting.png"].map((name) => fileOf(name))
  )
  await expect(row(page, "large.png")).toContainText("Not added.")
  await expect(row(page, "waiting.png")).toContainText("Waiting")
  await expect.poll(uploads).toBe(3)
  await page.keyboard.press("Escape")
  await expect(page.getByText("4 images are being uploaded.")).toBeVisible()

  await signOut(page)
  await fillLogin(page, other)
  await goToMedia(page)

  await expect(page.getByText("being uploaded")).toBeHidden()
  await expect(page.getByText("upload failed")).toBeHidden()
  await uploadButton(page).click()
  await expect(drop(page)).toBeVisible()
  await expect(drawer(page).getByRole("listitem")).toHaveCount(0)
  // The places of the three are free now, so give the fourth time to go.
  await page.waitForTimeout(1_000)
  expect(uploads()).toBe(3)
})

test("after a logout, the same user can send what waited", async ({
  page,
  request,
}) => {
  await store(request, "first.png")
  await openAdmin(page, PATH)
  await uploadButton(page).click()
  const answers = await holdAnswers(page)
  const uploads = countUploads(page)
  await choose(
    page,
    ...["a.png", "b.png", "c.png", "waiting.png"].map((name) => fileOf(name))
  )
  await expect.poll(uploads).toBe(3)
  await page.keyboard.press("Escape")

  await signOut(page)
  const refused = page.waitForResponse(
    (answer) =>
      answer.url().includes("/admin/users/me?fields=id") &&
      answer.status() === 401
  )
  for (let index = 0; index < 3; index++) {
    await answers.letThrough()
  }
  await refused
  await fillLogin(page)
  await goToMedia(page)

  await expect(page.getByText("1 upload failed.")).toBeVisible()
  await page.getByRole("button", { name: "Show uploads" }).click()
  await expect(row(page, "waiting.png")).toContainText("Your login has ended")
  expect(uploads()).toBe(3)
  await drawer(page)
    .getByRole("button", { name: "Send waiting.png again" })
    .click()
  await answers.letThrough()
  await expect(row(page, "waiting.png")).toContainText("Added")
})

test("an error of the server does not say that nothing was stored", async ({
  page,
}) => {
  await openAdmin(page, PATH)
  await expect(page.getByText("No images yet")).toBeVisible()
  // The image is stored, and the answer breaks after that.
  await page.route(`**${IMAGES}`, async (route) => {
    await route.fetch()
    await route.fulfill({
      status: 500,
      json: { type: "unknown_error", message: "An unknown error occurred." },
    })
  })
  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).click()
  await (await chooser).setFiles([fileOf("broken.png")])

  await expect(row(page, "broken.png")).toContainText(
    "the image may be in the library already"
  )
  await expect(names(page)).toHaveText(["broken.png"])
})

test("closing the tab during an upload asks first", async ({ page }) => {
  await openAdmin(page, PATH)
  await expect(page.getByText("No images yet")).toBeVisible()
  const answers = await holdAnswers(page)
  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).click()
  await (await chooser).setFiles([fileOf("one.png")])
  await answers.isHeld()

  const asked = page.waitForEvent("dialog")
  await page.close({ runBeforeUnload: true })
  const dialog = await asked
  expect(dialog.type()).toBe("beforeunload")
  await dialog.dismiss()

  await answers.letThrough()
  await expect(row(page, "one.png")).toContainText("Added")
})

test("filters, search and sorting are in the address", async ({
  page,
  request,
  post,
  sql,
}) => {
  const used = await store(request, "banana.png")
  await store(request, "Cherry.gif", GIF, "image/gif")
  const old = await store(request, "apple.png")
  await sql(
    "update storefront_studio_image set created_at = '2020-01-01' where id = $1",
    [old]
  )
  await post("/admin/content/entries", {
    type: "page",
    fields: { seo_image: used },
  })
  await openAdmin(page, PATH)
  await expect(names(page)).toHaveText(["Cherry.gif", "banana.png", "apple.png"])
  await expect(tiles(page).nth(1)).toContainText("Used in 1")

  const filterBy = async (name: string, ...options: string[]) => {
    await page.getByRole("button", { name: "Add filter" }).click()
    await page.getByRole("menuitem", { name, exact: true }).click()
    const filter = page.getByRole("dialog", { name, exact: true })
    for (const option of options) {
      await filter.getByRole("button", { name: option, exact: true }).click()
    }
    await page.keyboard.press("Escape")
    await expect(filter).toBeHidden()
  }
  const clearAll = page.getByRole("button", { name: "Clear all" })

  // Of the two, only the last one counts.
  await filterBy("Use", "Used", "Not used")
  await expect(names(page)).toHaveText(["Cherry.gif", "apple.png"])
  expect(query(page)).toEqual({ is_used: "false" })
  await clearAll.click()
  await filterBy("Use", "Used")
  await expect(names(page)).toHaveText(["banana.png"])
  await page.reload()
  await expect(names(page)).toHaveText(["banana.png"])
  await expect(page.getByRole("group", { name: "Use" })).toHaveText("UseisUsed")
  await clearAll.click()

  await filterBy("Uploaded", "Today")
  await expect(names(page)).toHaveText(["Cherry.gif", "banana.png"])
  await clearAll.click()

  await filterBy("Type", "PNG", "SVG")
  await expect(names(page)).toHaveText(["banana.png", "apple.png"])
  await page.getByRole("searchbox", { name: "Search" }).fill("an")
  await expect(names(page)).toHaveText(["banana.png"])
  await page.getByRole("searchbox", { name: "Search" }).fill("a")
  await expect(names(page)).toHaveText(["banana.png", "apple.png"])
  await page.getByRole("button", { name: "Sort" }).click()
  await page.getByRole("menuitemradio", { name: "Name" }).click()
  await page.getByRole("menuitemradio", { name: "Ascending" }).click()
  await page.keyboard.press("Escape")
  await expect(names(page)).toHaveText(["apple.png", "banana.png"])

  await page.reload()
  await expect(names(page)).toHaveText(["apple.png", "banana.png"])
  await expect(page.getByRole("searchbox", { name: "Search" })).toHaveValue("a")
  expect(query(page)).toEqual({
    type: "image/png,image/svg+xml",
    q: "a",
    order: "name",
  })

  await page.goto(`/app${PATH}?q=nothing`)
  await expect(page.getByText("No results")).toBeVisible()
  await expect(page.getByText("No images yet")).toBeHidden()
  // An old or edited link that says both says nothing.
  await page.goto(`/app${PATH}?is_used=true,false`)
  await expect(names(page)).toHaveCount(3)
})

test("a large library has pages, and can be loaded again after an error", async ({
  page,
  request,
}) => {
  for (let number = 1; number <= 16; number++) {
    await store(request, `${number}.png`)
  }
  await openAdmin(page, PATH)
  await expect(names(page)).toHaveCount(15)
  // As drawn, and lower than Medusa's own.
  const pages = (await page.locator(".sfs-pagination").boundingBox())!
  expect(pages.height).toBe(48)
  await page.getByRole("button", { name: "Next" }).click()
  await expect(names(page)).toHaveText(["1.png"])
  await expect(page).toHaveURL(/\?offset=15$/)
  await page.reload()
  await expect(names(page)).toHaveText(["1.png"])

  await page.route(`**${IMAGES}?*`, (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await page.reload()
  await expect(page.getByRole("alert")).toContainText(
    "The images could not be loaded"
  )
  await page.unroute(`**${IMAGES}?*`)
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(names(page)).toHaveText(["1.png"])
})

test("the keyboard alone is enough", async ({ page, request }) => {
  await store(request, "first.png")
  await openAdmin(page, PATH)
  // Early, because a key does not wait until the browser listens for the dialog.
  const chooser = page.waitForEvent("filechooser")
  await uploadButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(drop(page)).toBeFocused()

  await page.keyboard.press("Enter")
  await (
    await chooser
  ).setFiles([
    fileOf("bad.png", Buffer.from("no image")),
    fileOf("worse.png", Buffer.from("no image")),
  ])
  await expect(row(page, "bad.png")).toContainText("Not added.")
  await expect(row(page, "worse.png")).toContainText("Not added.")

  await page.keyboard.press("Tab")
  await expect(
    drawer(page).getByRole("button", { name: "Dismiss bad.png" })
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(
    drawer(page).getByRole("button", { name: "Dismiss worse.png" })
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(drawer(page).getByRole("listitem")).toHaveCount(0)
  await expect(drop(page)).toBeFocused()

  await page.keyboard.press("Escape")
  await expect(uploadButton(page)).toBeFocused()
})

test("on a phone, everything is as wide as the screen", async ({
  page,
  request,
}) => {
  const long = `${"a-name-without-any-end-".repeat(5)}.png`
  await store(request, long)
  await store(request, "second.png")
  await page.setViewportSize(PHONE)
  await openAdmin(page, PATH)

  await expect(
    page.getByRole("button", { name: "Storefront section: Media" })
  ).toHaveText("Media")
  const [first, second] = await Promise.all(
    [0, 1].map(async (index) => (await tiles(page).nth(index).boundingBox())!)
  )
  // Two beside each other.
  expect(second!.y).toBe(first!.y)
  expect(second!.x + second!.width).toBeLessThanOrEqual(PHONE.width)

  await uploadButton(page).click()
  await choose(page, fileOf(long, Buffer.from("no image")))
  const button = drawer(page).getByRole("button", { name: /^Dismiss a-name/ })
  // The drawer slides in from the side.
  await expect
    .poll(async () => {
      const { x, width } = (await button.boundingBox())!
      return x + width
    })
    .toBeLessThanOrEqual(PHONE.width)
  const box = (await button.boundingBox())!
  // Large enough for a finger.
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(PHONE.width)
})
