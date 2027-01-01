import type { Locator, Page } from "@playwright/test"
import {
  addUser,
  answerOf,
  button,
  changesDialog,
  close,
  editor,
  ENTRIES,
  expectLive,
  field,
  PATH,
  progress,
  prompt,
  publishPage,
  tab,
  tapHeight,
  toggle,
  watchChanges,
} from "./editor"
import {
  altField,
  fileOf,
  imageCard,
  IMAGES,
  picker,
  pickerButton,
  previewImage,
  storeImage,
  tile,
  upload,
} from "./images"
import { hero } from "./preview"
import {
  expect,
  openAdmin,
  PHONE,
  setLocales,
  signIn,
  test as base,
  titles,
} from "./test"

const LV = "lv-LV"

const test = base.extend<{
  /** Adds an image without the browser, and gives back its id. */
  store: (
    ...args: Parameters<typeof storeImage> extends [any, ...infer Rest]
      ? Rest
      : never
  ) => Promise<string>
  /** Creates a page with one Hero, opens it with the Hero's form, and gives its id. */
  openHero: (fields?: object, draft?: object) => Promise<string>
  draftOf: (id: string) => Promise<any>
}>({
  store: async ({ request }, use) => {
    await use((...args) => storeImage(request, ...args))
  },
  openHero: async ({ page, post }, use) => {
    await use(async (fields, draft) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About us",
        slug: "about-us",
        blocks: [hero("Hello", fields)],
        ...draft,
      })
      await openAdmin(page, `${PATH}/${entry.id}`)
      await toggle(page, "Hero: Hello").click()
      return entry.id
    })
  },
  draftOf: async ({ get }, use) => {
    await use(async (id) => (await get(`${ENTRIES}/${id}`)).entry.draft)
  },
})

const add = (page: Page, label = "Image") => button(page, `Add image: ${label}`)
const replace = (page: Page, label = "Image") =>
  button(page, `Replace: ${label}`)
const remove = (page: Page, label = "Image") => button(page, `Remove: ${label}`)
/** In a language, while the image is the original's. */
const change = (page: Page) => button(page, "Change Image")
const chooseImage = async (page: Page, name: string) => {
  await tile(page, name).click()
  await pickerButton(page, "Use image").click()
  await expect(picker(page)).toBeHidden()
}
const selector = (page: Page) =>
  editor(page).getByRole("combobox", { name: "Language" })
async function chooseLanguage(page: Page, name: string | RegExp) {
  await selector(page).click()
  await page.getByRole("option", { name }).click()
}
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })

// Also after a test that failed.
test.afterEach(({ get, post }) => setLocales(get, post))

test("an image is chosen, replaced and removed in a Hero", async ({
  page,
  store,
  openHero,
  draftOf,
}) => {
  const shirt = await store("shirt.png", { alt: "Linen shirt" })
  const towel = await store("towel.png")
  const id = await openHero()
  const stored = async () => (await draftOf(id)).blocks[0].fields.image

  await add(page).click()
  await expect(picker(page).getByRole("searchbox")).toBeFocused()
  await expect(altField(page)).toHaveCount(0)
  await expect(pickerButton(page, "Use image")).toBeDisabled()
  await expect(pickerButton(page, "Use image")).toHaveAccessibleDescription(
    "Choose an image first."
  )
  await tile(page, "shirt.png").click()
  await expect(tile(page, "shirt.png")).toHaveAttribute("aria-pressed", "true")
  await expect(tile(page, "towel.png")).toHaveAttribute("aria-pressed", "false")
  await expect(altField(page)).toHaveValue("Linen shirt")
  await pickerButton(page, "Use image").click()

  await expect(picker(page)).toBeHidden()
  await expect(replace(page)).toBeFocused()
  await expect(imageCard(page, "Image")).toContainText("shirt.png")
  await expect(imageCard(page, "Image")).toContainText("Alt text: Linen shirt")
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe(shirt)
  await expect(previewImage(page)).toHaveAttribute("alt", "Linen shirt")

  // The one that is there is chosen already. The search finds another.
  await replace(page).click()
  await expect(tile(page, "shirt.png")).toHaveAttribute("aria-pressed", "true")
  await picker(page).getByRole("searchbox").fill("tow")
  await expect(tile(page, "shirt.png")).toHaveCount(0)
  await chooseImage(page, "towel.png")
  await expect(imageCard(page, "Image")).toContainText("No alt text")
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe(towel)

  // Neither a look at it nor the same image is a change.
  const sent = watchChanges(page)
  await replace(page).click()
  await tile(page, "shirt.png").click()
  await pickerButton(page, "Cancel").click()
  await expect(picker(page)).toBeHidden()
  await expect(replace(page)).toBeFocused()
  await replace(page).click()
  await pickerButton(page, "Use image").click()
  await expect(imageCard(page, "Image")).toContainText("towel.png")
  expect(sent).toEqual([])

  await remove(page).click()
  await expect(add(page)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe("")
  await expect(previewImage(page)).toHaveCount(0)
})

test("the sharing image is chosen, replaced and removed in Settings", async ({
  page,
  store,
  openHero,
  draftOf,
}) => {
  const shirt = await store("shirt.png", { alt: "Linen shirt" })
  const towel = await store("towel.png")
  const id = await openHero()
  const label = "Sharing image"
  const stored = async () => (await draftOf(id)).fields.seo_image
  await tab(page, "Settings").click()

  await expect(editor(page)).toContainText("Shown when someone shares the link")
  await add(page, label).click()
  await chooseImage(page, "shirt.png")
  await expect(imageCard(page, label)).toContainText(
    /shirt\.pngShown when someone shares the link/
  )
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe(shirt)

  await replace(page, label).click()
  await chooseImage(page, "towel.png")
  await expect(replace(page, label)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe(towel)

  await remove(page, label).click()
  await expect(add(page, label)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe("")
})

test("what is uploaded in the library is chosen, unless someone chose first", async ({
  page,
  openHero,
  get,
  draftOf,
}) => {
  const id = await openHero()
  await add(page).click()
  await expect(picker(page)).toContainText("No images yet")
  await expect(pickerButton(page, "Upload")).toBeFocused()

  await upload(page, fileOf("shirt.png"), fileOf("towel.png"))
  await expect(tile(page, "shirt.png")).toHaveAttribute("aria-pressed", "true")
  await expect(tile(page, "towel.png")).toHaveAttribute("aria-pressed", "false")
  await expect(picker(page)).toContainText("shirt.png was uploaded and is chosen.")
  await altField(page).fill("Linen shirt")

  // What is not an image says why. What is typed stays, whatever is uploaded.
  await upload(page, fileOf("notes.png", Buffer.from("Text")), fileOf("hat.png"))
  await expect(tile(page, "hat.png")).toHaveAttribute("aria-pressed", "false")
  await expect(
    picker(page).getByRole("listitem", { name: "notes.png" })
  ).toContainText("This is not a JPG, PNG, WebP, GIF or SVG")
  await expect(altField(page)).toHaveValue("Linen shirt")

  await pickerButton(page, "Use image").click()
  await expect(imageCard(page, "Image")).toContainText("Alt text: Linen shirt")
  await expect(progress(page)).toHaveText("Saved")
  const { image } = (await draftOf(id)).blocks[0].fields
  expect((await get(`${IMAGES}/${image}`)).image).toMatchObject({
    name: "shirt.png",
    alt: "Linen shirt",
  })
})

test("an alt text that is changed there is saved with the image, and shown in the preview", async ({
  page,
  store,
  openHero,
  get,
}) => {
  const image = await store("shirt.png", { alt: "Shirt" })
  await store("towel.png")
  await openHero({ image })
  await expect(previewImage(page)).toHaveAttribute("alt", "Shirt")
  const sent = watchChanges(page)

  await replace(page).click()
  await altField(page).fill("Linen shirt on a hanger")
  await altField(page).press("Enter")
  await expect(picker(page)).toBeHidden()
  await expect(imageCard(page, "Image")).toContainText(
    "Alt text: Linen shirt on a hanger"
  )
  await expect(previewImage(page)).toHaveAttribute(
    "alt",
    "Linen shirt on a hanger"
  )
  expect((await get(`${IMAGES}/${image}`)).image.alt).toBe(
    "Linen shirt on a hanger"
  )
  // The page has the same image as before.
  expect(sent).toEqual([])
})

test("an alt text that is not saved is not lost without a question", async ({
  page,
  context,
  store,
  openHero,
  get,
}) => {
  const image = await store("shirt.png", { alt: "Shirt" })
  await store("towel.png", { alt: "Towel" })
  await openHero({ image })
  // From the list, so that there is a way back.
  await close(page)
  await titles(page).click()
  await toggle(page, "Hero: Hello").click()
  await replace(page).click()
  await altField(page).fill("Linen")

  for (const leave of [
    () => page.keyboard.press("Escape"),
    () => pickerButton(page, "Cancel").click(),
    () => page.goBack(),
  ]) {
    await leave()
    await expect(prompt(page)).toContainText("Leave without saving?")
    await prompt(page).getByRole("button", { name: "Keep editing" }).click()
    await expect(prompt(page)).toBeHidden()
    await expect(altField(page)).toHaveValue("Linen")
  }
  await tile(page, "towel.png").click()
  await expect(prompt(page)).toContainText(
    "Choose another image without saving?"
  )
  await prompt(page)
    .getByRole("button", { name: "Choose without saving" })
    .click()
  await expect(tile(page, "towel.png")).toHaveAttribute("aria-pressed", "true")
  await expect(altField(page)).toHaveValue("Towel")
  expect((await get(`${IMAGES}/${image}`)).image.alt).toBe("Shirt")

  // A save that fails leaves the library open, with what was typed.
  await altField(page).fill("Bath towel")
  await context.setOffline(true)
  await pickerButton(page, "Use image").click()
  const notice = picker(page).getByRole("alert")
  await expect(notice).toContainText("Your changes are not saved.")
  await expect(notice).toBeFocused()
  await context.setOffline(false)
  await expect(altField(page)).toHaveValue("Bath towel")
  await pickerButton(page, "Use image").click()
  await expect(imageCard(page, "Image")).toContainText("Alt text: Bath towel")
})

test("the library opened before the field has its image chooses it later", async ({
  page,
  store,
  openHero,
}) => {
  const image = await store("shirt.png", { alt: "Shirt" })
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route(`**${IMAGES}/${image}`, async (route) => {
    await held
    await route.fallback()
  })
  await openHero({ image })
  await replace(page).click()
  await expect(tile(page, "shirt.png")).toHaveAttribute("aria-pressed", "false")
  answer()
  await expect(tile(page, "shirt.png")).toHaveAttribute("aria-pressed", "true")
  await expect(altField(page)).toHaveValue("Shirt")
})

test("going back without the alt text still asks about the page", async ({
  page,
  store,
  openHero,
  get,
  draftOf,
}) => {
  const image = await store("shirt.png", { alt: "Shirt" })
  const id = await openHero({ image })
  const own = page.url()
  const openFromList = async () => {
    await titles(page).click()
    await toggle(page, "Hero: Hello").click()
  }
  /** Types an alt text, goes back, and drops the alt text. */
  const goBack = async () => {
    await replace(page).click()
    await altField(page).fill("Linen")
    await page.goBack()
    await expect(prompt(page)).toContainText(
      "The alt text is not saved and will be lost."
    )
    await prompt(page)
      .getByRole("button", { name: "Leave without saving" })
      .click()
    await expect(picker(page)).toBeHidden()
  }
  // From the list, so that there is a way back.
  await close(page)
  await openFromList()

  // An address that is refused is not saved, so the page has a question too.
  await field(page, "Address").fill("About us!")
  await expect(progress(page)).toHaveText("Not everything is saved")
  await goBack()
  await expect(prompt(page)).toContainText(
    "A value with an error is not saved and will be lost."
  )
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  await expect(prompt(page)).toBeHidden()
  await expect(page).toHaveURL(own)
  await expect(field(page, "Address")).toHaveValue("/About us!")

  // With nothing to lose in the picker, only the page is asked about.
  const pageQuestion = async () => {
    await expect(prompt(page)).toContainText(
      "A value with an error is not saved and will be lost."
    )
    await prompt(page).getByRole("button", { name: "Keep editing" }).click()
    await expect(prompt(page)).toBeHidden()
    await expect(page).toHaveURL(own)
  }
  await replace(page).click()
  await expect(altField(page)).toHaveValue("Shirt")
  await page.goBack()
  await pageQuestion()
  // Medusa's own shortcut to the orders is another way out.
  await picker(page).getByRole("button", { name: /shirt/ }).first().focus()
  await page.keyboard.press("g")
  await page.keyboard.press("o")
  await pageQuestion()

  // A save is waited for, and then the page has its question.
  let answer = () => {}
  const answered = new Promise<void>((resolve) => (answer = resolve))
  const address = `**${IMAGES}/${image}`
  await page.route(address, async (route) => {
    if (route.request().method() === "POST") {
      await answered
    }
    await route.fallback()
  })
  await altField(page).fill("Blue shirt")
  const isSent = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().endsWith(image)
  )
  await pickerButton(page, "Use image").click()
  await isSent
  await page.goBack()
  await expect(page).toHaveURL(own)
  await expect(prompt(page)).toHaveCount(0)
  answer()
  await pageQuestion()
  await expect(picker(page)).toBeHidden()
  await page.unroute(address)
  expect((await get(`${IMAGES}/${image}`)).image.alt).toBe("Blue shirt")

  // An alt text that is typed while the page is being saved has its question too.
  let saved = () => {}
  const isSaved = new Promise<void>((resolve) => (saved = resolve))
  const draft = `**${ENTRIES}/${id}`
  await page.route(draft, async (route) => {
    if (route.request().method() === "POST") {
      await isSaved
    }
    await route.fallback()
  })
  const isSaving = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().endsWith(id)
  )
  await field(page, "Address").fill("/about")
  await replace(page).click()
  await isSaving
  await page.goBack()
  await altField(page).fill("Linen")
  saved()
  await expect(prompt(page)).toContainText(
    "The alt text is not saved and will be lost."
  )
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  await expect(altField(page)).toHaveValue("Linen")
  await expect(page).toHaveURL(own)
  await page.unroute(draft)
  await altField(page).fill("Blue shirt")
  await page.keyboard.press("Escape")
  await expect(picker(page)).toBeHidden()

  // With nothing else to lose, there is no second question.
  await field(page, "Address").fill("/about")
  await expect(progress(page)).toHaveText("Saved")
  await goBack()
  await expect(editor(page)).toBeHidden()
  await expect(prompt(page)).toHaveCount(0)
  await expect(page).toHaveURL(`/app${PATH}`)
  expect((await draftOf(id)).slug).toBe("about")
  expect((await get(`${IMAGES}/${image}`)).image.alt).toBe("Blue shirt")
})

test("an image that could not be loaded is loaded again with the keyboard", async ({
  page,
  store,
  openHero,
}) => {
  const image = await store("shirt.png", { alt: "Shirt" })
  let isBroken = true
  const waiting: (() => void)[] = []
  let isHeld = false
  await page.route(`**${IMAGES}/${image}`, async (route) => {
    if (isHeld) {
      await new Promise<void>((resolve) => waiting.push(resolve))
    }
    if (isBroken) {
      // A refusal, which is not tried a second time by itself.
      return route.fulfill({ status: 400, json: { message: "Broken" } })
    }
    await route.fallback()
  })
  await openHero({ image })
  const card = imageCard(page, "Image")
  const again = card.getByRole("button", { name: "Try again" })
  await expect(card).toContainText("The image could not be loaded")
  // The bin is beside "Replace", and not over it.
  const [replaceBox, binBox] = [
    (await replace(page).boundingBox())!,
    (await remove(page).boundingBox())!,
  ]
  expect(binBox.x).toBeGreaterThanOrEqual(replaceBox.x + replaceBox.width)

  // The library gives the focus back to what opened it.
  await replace(page).click()
  await page.keyboard.press("Escape")
  await expect(replace(page)).toBeFocused()

  await page.keyboard.press("Shift+Tab")
  await expect(again).toBeFocused()
  isHeld = true
  for (const isLast of [false, true]) {
    isBroken = !isLast
    await page.keyboard.press("Enter")
    await expect.poll(() => waiting.length).toBe(1)
    // It says that it loads, and nothing of the card goes away meanwhile.
    await expect(card.getByRole("button").first()).toBeDisabled()
    await expect(card).toContainText("The image could not be loaded")
    waiting.pop()!()
    if (!isLast) {
      await expect(again).toBeEnabled()
      await expect(again).toBeFocused()
    }
  }
  await expect(card).toContainText("shirt.png")
  await expect(again).toHaveCount(0)
  await expect(replace(page)).toBeFocused()
})

test("dragging an image of the library does not upload it again", async ({
  page,
  store,
  openHero,
}) => {
  await store("shirt.png")
  // Its address is another one in these tests, and only a loaded image is dragged.
  await page.route("**/static/**", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: fileOf("shirt.png").buffer,
    })
  )
  await openHero()
  await add(page).click()
  const image = tile(page, "shirt.png").locator("img")
  await expect
    .poll(() => image.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0)
  // The drag of an image has the image as a file, which the drawer would take.
  // Playwright's own drop leaves the file out, so the test is that none starts.
  await page.evaluate(() =>
    window.addEventListener("dragstart", () => (document.title = "Dragged"))
  )
  const box = (await image.boundingBox())!
  await page.mouse.move(box.x + 30, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 60, box.y + 45, { steps: 8 })
  await page.mouse.up()
  await expect(page).not.toHaveTitle("Dragged")
})

test("a language has the original's image until it gets its own, and can go back", async ({
  page,
  get,
  post,
  store,
  openHero,
  draftOf,
}) => {
  await setLocales(get, post, LV)
  const image = await store("shirt.png", {
    alt: "Linen shirt",
    translations: { [LV]: "Lina krekls" },
  })
  const towel = await store("towel.png", { alt: "Towel" })
  const id = await openHero({ image })
  const own = async () => (await draftOf(id)).blocks[0].translations[LV]?.image
  await chooseLanguage(page, /^Latvian/)

  await expect(imageCard(page, "Image")).toContainText(
    "shirt.pngSame as in English"
  )
  await expect(remove(page)).toHaveCount(0)
  await expect(previewImage(page)).toHaveAttribute("alt", "Lina krekls")
  // The same image is no change, or it would not follow the original any more.
  await change(page).click()
  await expect(altField(page, "Alt text in English")).toHaveValue("Linen shirt")
  await pickerButton(page, "Use image").click()
  await expect(imageCard(page, "Image")).toContainText("Same as in English")

  await change(page).click()
  await chooseImage(page, "towel.png")
  await expect(replace(page)).toBeFocused()
  await expect(imageCard(page, "Image")).toContainText("towel.pngAlt text: Towel")
  await expect(editor(page)).toContainText("English: shirt.png")
  await expect(editor(page)).toContainText(
    "Remove it to use the same image as in English."
  )
  await expect(progress(page)).toHaveText("Saved")
  expect((await own()).value).toBe(towel)
  await expect(previewImage(page)).toHaveAttribute("alt", "Towel")

  await remove(page).click()
  await expect(change(page)).toBeFocused()
  await expect(imageCard(page, "Image")).toContainText("Same as in English")
  await expect(progress(page)).toHaveText("Saved")
  expect(await own()).toBeUndefined()

  // Without an image in the original, there is nothing to be the same as.
  await tab(page, "Settings").click()
  await expect(editor(page)).toContainText("No image in English")
  await expect(add(page, "Sharing image")).toBeVisible()
})

test("a restored version whose image is gone says so, and the refused publish leads there", async ({
  page,
  request,
  post,
  store,
}) => {
  const image = await store("shirt.png")
  const page_ = { title: "About us", slug: "about-us" }
  let { entry } = await post(ENTRIES, {
    type: "page",
    ...page_,
    blocks: [hero("Hello", { image })],
  })
  const path = `${ENTRIES}/${entry.id}`
  const revision = () => entry.draft.revision
  ;({ entry } = await post(`${path}/publish`, { revision: revision() }))
  ;({ entry } = await post(path, {
    revision: revision(),
    ...page_,
    blocks: [hero("Hello")],
  }))
  ;({ entry } = await post(`${path}/publish`, { revision: revision() }))
  const deleted = await request.delete(`${IMAGES}/${image}`, {
    headers: await signIn(request),
  })
  expect(deleted.ok(), await deleted.text()).toBe(true)
  await post(`${path}/versions/1/restore`, { revision: revision() })

  await openAdmin(page, `${PATH}/${entry.id}`)
  await publishPage(page)
  const problem = problems(page).getByRole("button")
  await expect(problem).toHaveText(
    "Hero, Image: This image doesn’t exist any more. Choose another one, or remove it."
  )
  await problem.click()
  await expect(replace(page)).toBeFocused()
  await expect(imageCard(page, "Image")).toContainText("Missing image")
  await expect(imageCard(page, "Image")).toHaveAttribute("data-invalid", "true")
  await expect(replace(page)).toHaveAccessibleDescription(
    /This image doesn’t exist any more/
  )

  await remove(page).click()
  await expect(problems(page)).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  await publishPage(page)
  await expectLive(page, "About us")
})

test("an image that was changed in Medusa is settled, both ways", async ({
  page,
  get,
  post,
  store,
  draftOf,
}) => {
  await setLocales(get, post, LV)
  const image = await store("shirt.png")
  const [towel, hat] = [await store("towel.png"), await store("hat.png")]
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "About us",
    slug: "about-us",
    fields: { seo_image: image },
    blocks: ["One", "Two"].map((heading) => ({
      ...hero(heading, { image }),
      translations: { [LV]: { image: { value: towel } } },
    })),
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  const { blocks } = await draftOf(entry.id)
  for (const { id } of blocks) {
    const { translations } = await get(
      `/admin/translations?reference_id=${id}&locale_code=${LV}`
    )
    await post("/admin/translations/batch", {
      update: [{ id: translations[0].id, translations: { image: hat } }],
    })
  }

  await openAdmin(page, `${PATH}/${entry.id}`)
  await button(page, "Next change").click()
  const versions = editor(page).getByRole("group", { name: "Image" })
  await expect(button(page, "Keep the draft: Image")).toBeFocused()
  await expect(versions).toContainText("English: shirt.png")
  await expect(versions).toContainText("In this drafttowel.png")
  await expect(versions).toContainText("Live nowhat.png")
  await button(page, "Keep the draft: Image").click()
  await expect(replace(page)).toBeFocused()
  await expect(imageCard(page, "Image")).toContainText("towel.png")
  await toggle(page, "Hero: One").click()

  await button(page, "Next change").click()
  await button(page, "Use the live image: Image").click()
  await expect(imageCard(page, "Image")).toContainText("hat.png")
  await expect(progress(page)).toHaveText("Saved")
  const draft = await draftOf(entry.id)
  expect(
    draft.blocks.map(({ translations }: any) => translations[LV].image)
  ).toEqual([
    { value: towel, original: image, replaces: hat },
    { value: hat, original: image },
  ])
  await publishPage(page)
  await expectLive(page, "About us")
})

test("an image is among the changes that someone else was faster with", async ({
  page,
  request,
  store,
  openHero,
}) => {
  const image = await store("shirt.png")
  await store("towel.png")
  const id = await openHero({ image }, { fields: { seo_image: image } })
  await expect(imageCard(page, "Image")).toContainText("shirt.png")
  await answerOf(
    request.post(`${ENTRIES}/${id}`, {
      data: { revision: 1, title: "Theirs", slug: "about-us" },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )
  await replace(page).click()
  await chooseImage(page, "towel.png")
  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /^Hero, Image\s*towel\.png/,
  ])
})

test("an Escape as soon as the library opens closes only the library", async ({
  page,
  store,
  openHero,
}) => {
  const image = await store("shirt.png")
  await openHero({ image })
  await replace(page).evaluate((button: HTMLElement) => {
    // Sooner than any key of a person or of Playwright.
    new MutationObserver((_changes, observer) => {
      if (document.querySelectorAll("[role=dialog]").length === 2) {
        observer.disconnect()
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
          })
        )
      }
    }).observe(document.body, { childList: true, subtree: true })
    button.click()
  })
  await expect(picker(page)).toBeHidden()
  await expect(replace(page)).toBeFocused()
})

test("an image is chosen and removed with the keyboard only", async ({
  page,
  store,
  openHero,
}) => {
  await store("shirt.png")
  await store("towel.png")
  await openHero()
  const tabTo = async (target: Locator) => {
    for (let count = 0; count < 20; count++) {
      if (await target.evaluate((element) => element.matches(":focus"))) {
        return
      }
      await page.keyboard.press("Tab")
    }
    await expect(target).toBeFocused()
  }
  await field(page, "Heading").focus()
  await tabTo(add(page))
  await page.keyboard.press("Enter")
  await expect(picker(page).getByRole("searchbox")).toBeFocused()
  await page.keyboard.type("shirt")
  await expect(tile(page, "towel.png")).toHaveCount(0)
  await tabTo(tile(page, "shirt.png"))
  await page.keyboard.press("Space")
  await tabTo(altField(page))
  await page.keyboard.type("Linen shirt")
  await page.keyboard.press("Enter")

  await expect(picker(page)).toBeHidden()
  await expect(replace(page)).toBeFocused()
  await expect(imageCard(page, "Image")).toContainText("Alt text: Linen shirt")
  await page.keyboard.press("Enter")
  await expect(picker(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(replace(page)).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(remove(page)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(add(page)).toBeFocused()
})

test("on a phone, everything fits and is large enough for a finger", async ({
  page,
  store,
  openHero,
}) => {
  const name = `${"a-name-without-any-end-".repeat(5)}.png`
  const image = await store(name, { alt: "A long alt text ".repeat(10) })
  await store("towel.png")
  await page.setViewportSize(PHONE)
  await openHero({ image })
  const card = imageCard(page, "Image")
  await expect(card).toContainText(name)
  await expect(card.getByText("Has alt text")).toBeVisible()
  await expect(card.getByText(/^Alt text:/)).toBeHidden()
  const isTooWide = (dialog: Locator) =>
    dialog.evaluate((element) => element.scrollWidth > element.clientWidth)
  for (const target of [replace(page), remove(page)]) {
    await target.scrollIntoViewIfNeeded()
    expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
  }
  expect(await isTooWide(editor(page))).toBe(false)

  await replace(page).click()
  await expect(tile(page, "towel.png")).toBeVisible()
  for (const target of [
    pickerButton(page, "Upload"),
    pickerButton(page, "Cancel"),
    pickerButton(page, "Use image"),
    altField(page),
  ]) {
    await target.scrollIntoViewIfNeeded()
    // The drawer slides in from the side.
    await expect
      .poll(async () => {
        const { x, width } = (await target.boundingBox())!
        return x >= 0 && x + width <= PHONE.width
      })
      .toBe(true)
    expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
  }
  expect(await isTooWide(picker(page))).toBe(false)
  await chooseImage(page, "towel.png")
  await expect(card).toContainText("towel.png")
  await remove(page).click()
  expect((await add(page).boundingBox())!.height).toBeGreaterThanOrEqual(44)
})
