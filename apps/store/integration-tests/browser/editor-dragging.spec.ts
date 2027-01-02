/** Dragging blocks, items of a list and chosen products to another place. */
import type { Locator, Page } from "@playwright/test"
import {
  button,
  editor,
  ENTRIES,
  field,
  holdChanges,
  PATH,
  progress,
  putFinger,
  questionTitles,
  tapHeight,
  toggle,
  watchChanges,
} from "./editor"
import { chosenProduct, chosenProducts, test } from "./products"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const handle = (page: Page, name: string) => button(page, `Move ${name}`)
/** What the bars of the blocks say, from top to bottom. */
const order = (page: Page) =>
  editor(page).getByRole("listitem").getByRole("heading", { level: 3 })
const told = (page: Page, text: string) =>
  editor(page).locator("[aria-live]", { hasText: text })
/** What scrolls. */
const form = (page: Page) => page.locator(".sfs-editor-body")
const scrolled = (page: Page) =>
  form(page).evaluate((element) => element.scrollTop)

const hero = (heading: string) => ({ type: "hero", fields: { heading } })
const about = (...blocks: object[]) => ({
  type: "page",
  title: "About",
  slug: "about",
  blocks,
})
const faq = (...questions: string[]) => ({
  type: "faq",
  fields: {
    heading: "Help",
    questions: questions.map((question) => ({
      fields: { question, answer: "Yes." },
    })),
  },
})
const names = (count: number) =>
  Array.from({ length: count }, (_, index) => `N${index + 1}`)

async function middleOf(target: Locator) {
  const { x, y, width, height } = (await target.boundingBox())!
  return { x: x + width / 2, y: y + height / 2 }
}

/** Picks it up and moves it to the place of another, without letting it go. */
async function dragTo(page: Page, from: Locator, to: Locator) {
  await from.scrollIntoViewIfNeeded()
  const start = await middleOf(from)
  const end = await middleOf(to)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 10 })
}

// Also after a test that failed.
test.afterEach(({ get, post }) => setLocales(get, post))

test("a block is dragged with the mouse, as one change, and stays open", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, about(hero("A"), hero("B"), hero("C")))
  const [a, b, c] = entry.draft.blocks
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Hero: B").click()
  const sent = watchChanges(page)

  // An open one goes past a closed one as soon as its end does.
  const start = await middleOf(handle(page, "Hero: B"))
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x, start.y + 60, { steps: 5 })
  await expect(told(page, "Hero: B would be 3 of 3.")).toBeAttached()
  // Longer than the pause that starts a save.
  await page.waitForTimeout(1_000)
  expect(sent).toEqual([])
  await expect(order(page)).toHaveText([/A$/, /^Hero$/, /C$/])
  await page.mouse.up()

  await expect(order(page)).toHaveText([/A$/, /C$/, /^Hero$/])
  await expect(told(page, "Hero: B is now block 3 of 3.")).toBeAttached()
  await expect(handle(page, "Hero: B")).toBeFocused()
  await expect(field(page, "Heading")).toHaveValue("B")
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([a, c, b])
  expect(sent).toHaveLength(1)

  await toggle(page, "Hero: B").click()
  await dragTo(page, handle(page, "Hero: B"), handle(page, "Hero: A"))
  await page.mouse.up()
  await expect(order(page)).toHaveText([/B$/, /A$/, /C$/])
  await expect(progress(page)).toHaveText("Saved")
  expect(sent).toHaveLength(2)
  await page.reload()
  await expect(order(page)).toHaveText([/B$/, /A$/, /C$/])
  expect(await stored()).toEqual([b, a, c])
})

test("a drag goes on over the preview, and ends there", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, about(hero("A"), hero("B")))
  await openAdmin(page, `${PATH}/${entry.id}`)
  const preview = editor(page).locator("iframe")
  await expect(
    preview.contentFrame().getByRole("heading", { name: "B" })
  ).toBeVisible()
  const start = await middleOf(handle(page, "Hero: A"))
  const over = await middleOf(preview)

  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(over.x, start.y + 80, { steps: 10 })
  await expect(told(page, "Hero: A would be 2 of 2.")).toBeAttached()
  await page.mouse.up()
  await expect(order(page)).toHaveText([/B$/, /A$/])
  await expect(editor(page).locator("[data-dragged]")).toHaveCount(0)
})

test("a block that is put back changes nothing, and the editor stays open", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, about(hero("A"), hero("B"), hero("C")))
  await openAdmin(page, `${PATH}/${entry.id}`)
  const sent = watchChanges(page)
  const isBack = async () => {
    await expect(told(page, "Hero: A stays 1 of 3.")).toBeAttached()
    await expect(order(page)).toHaveText([/A$/, /B$/, /C$/])
    await expect(handle(page, "Hero: A")).toBeFocused()
    await expect(editor(page).locator("[data-dragged]")).toHaveCount(0)
  }

  await dragTo(page, handle(page, "Hero: A"), handle(page, "Hero: C"))
  await expect(told(page, "Hero: A would be 3 of 3.")).toBeAttached()
  await page.keyboard.press("Escape")
  await isBack()
  await page.mouse.up()

  await page.keyboard.press("Space")
  await expect(
    told(page, "Hero: A is picked up. It is 1 of 3.")
  ).toBeAttached()
  await page.keyboard.press("ArrowDown")
  await expect(told(page, "Hero: A would be 2 of 3.")).toBeAttached()
  await page.keyboard.press("Escape")
  await isBack()

  // Put down where it was.
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Space")
  await isBack()

  // Whoever goes elsewhere types there, and moves nothing.
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowDown")
  await expect(told(page, "Hero: A would be 2 of 3.")).toBeAttached()
  await field(page, "Title").click()
  await expect(told(page, "Hero: A stays 1 of 3.")).toBeAttached()
  await expect(field(page, "Title")).toBeFocused()
  await expect(order(page)).toHaveText([/A$/, /B$/, /C$/])

  await page.waitForTimeout(1_000)
  expect(sent).toEqual([])
  // Without a drag, the key closes the editor as before.
  await page.keyboard.press("Escape")
  await expect(editor(page)).toBeHidden()
})

test("a block is moved with the keyboard, and Alt and the arrows still work", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, about(hero("A"), hero("B"), hero("C")))
  const [a, b, c] = entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Hero: A").click()
  const sent = watchChanges(page)

  await expect(handle(page, "Hero: A")).toHaveAccessibleDescription(
    "To move it, press Space, then the arrow keys, and Space again. Escape puts it back."
  )
  await handle(page, "Hero: A").focus()
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowDown")
  await expect(told(page, "Hero: A would be 2 of 3.")).toBeAttached()
  await page.keyboard.press("ArrowDown")
  await expect(told(page, "Hero: A would be 3 of 3.")).toBeAttached()
  // There is no place after the last one.
  await page.keyboard.press("ArrowDown")
  await page.waitForTimeout(1_000)
  expect(sent).toEqual([])
  await page.keyboard.press("Space")
  await expect(order(page)).toHaveText([/B$/, /C$/, /^Hero$/])
  await expect(told(page, "Hero: A is now block 3 of 3.")).toBeAttached()
  await expect(handle(page, "Hero: A")).toBeFocused()
  await expect(field(page, "Heading")).toHaveValue("A")

  await page.keyboard.press("Alt+ArrowUp")
  await expect(order(page)).toHaveText([/B$/, /^Hero$/, /C$/])
  await expect(handle(page, "Hero: A")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  await page.reload()
  await expect(order(page)).toHaveText([/B$/, /A$/, /C$/])
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks).toEqual([b, a, c])
})

test("a question is dragged with the mouse and with the keyboard", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(
    ENTRIES,
    about(hero("First"), faq("A", "B", "C"))
  )
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[1].fields.questions
  const [a, b, c] = await stored()
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "FAQ: Help").click()
  const sent = watchChanges(page)

  await dragTo(page, handle(page, "Question: A"), handle(page, "Question: C"))
  await expect(told(page, "Question: A would be 3 of 3.")).toBeAttached()
  await page.mouse.up()
  await expect(questionTitles(page)).toHaveText(["B", "C", "A"])
  await expect(told(page, "Question: A is now 3 of 3.")).toBeAttached()
  await expect(handle(page, "Question: A")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([b, c, a])
  expect(sent).toHaveLength(1)

  // The block that it is in stays where it is.
  await handle(page, "Question: C").focus()
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowUp")
  await expect(told(page, "Question: C would be 1 of 3.")).toBeAttached()
  await page.keyboard.press("Escape")
  await expect(questionTitles(page)).toHaveText(["B", "C", "A"])
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Space")
  await expect(questionTitles(page)).toHaveText(["C", "B", "A"])
  await expect(handle(page, "Question: C")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")

  await page.reload()
  await expect(order(page)).toHaveText([/First$/, /Help$/])
  await toggle(page, "FAQ: Help").click()
  await expect(questionTitles(page)).toHaveText(["C", "B", "A"])
  expect(await stored()).toEqual([c, b, a])
})

test("a chosen product is dragged by itself, and still opens its menu", async ({
  page,
  get,
  post,
  makeProducts,
}) => {
  const products = await makeProducts(
    "Sheet",
    "A linen tablecloth for twelve people",
    "Towel",
    "Apron"
  )
  const [sheet, cloth, towel, apron] = products
  const { entry } = await post(
    ENTRIES,
    about({ type: "product_grid", fields: { heading: "New", products } })
  )
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields.products
  const long = "A linen tablecloth for twelve people"
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  await expect(chosenProducts(page)).toHaveText(["Sheet", long, "Towel", "Apron"])
  const sent = watchChanges(page)

  await dragTo(page, chosenProduct(page, "Sheet"), chosenProduct(page, "Towel"))
  await expect(told(page, "Sheet would be 3 of 4.")).toBeAttached()
  await expect(page.getByRole("menu")).toBeHidden()
  await page.mouse.up()
  await expect(chosenProducts(page)).toHaveText([long, "Towel", "Sheet", "Apron"])
  await expect(told(page, "Sheet is now 3 of 4.")).toBeAttached()
  await expect(chosenProduct(page, "Sheet")).toBeFocused()
  await expect(page.getByRole("menu")).toBeHidden()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([cloth, towel, sheet, apron])
  expect(sent).toHaveLength(1)

  // One place at a time, also from one line to the next.
  await page.keyboard.press("Space")
  await expect(told(page, "Sheet is picked up. It is 3 of 4.")).toBeAttached()
  await page.keyboard.press("ArrowLeft")
  await expect(told(page, "Sheet would be 2 of 4.")).toBeAttached()
  await page.keyboard.press("ArrowUp")
  await expect(told(page, "Sheet would be 1 of 4.")).toBeAttached()
  await expect(page.getByRole("menu")).toBeHidden()
  await page.keyboard.press("Escape")
  await expect(chosenProducts(page)).toHaveText([long, "Towel", "Sheet", "Apron"])
  await expect(chosenProduct(page, "Sheet")).toBeFocused()
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Space")
  await expect(chosenProducts(page)).toHaveText([long, "Towel", "Apron", "Sheet"])
  await expect(chosenProduct(page, "Sheet")).toBeFocused()
  await expect(page.getByRole("menu")).toBeHidden()

  await chosenProduct(page, "Apron").click()
  await expect(page.getByRole("menuitem", { name: "Remove" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(chosenProduct(page, "Apron")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menu")).toBeVisible()
  await page.keyboard.press("Escape")

  await expect(progress(page)).toHaveText("Saved")
  await page.reload()
  await toggle(page, "Product grid: New").click()
  await expect(chosenProducts(page)).toHaveText([long, "Towel", "Apron", "Sheet"])
  expect(await stored()).toEqual([cloth, towel, apron, sheet])
})

test("a key that is held down puts a product down, and does no more", async ({
  page,
  post,
  makeProducts,
}) => {
  const products = await makeProducts("Sheet", "Towel", "Apron")
  const { entry } = await post(
    ENTRIES,
    about({ type: "product_grid", fields: { heading: "New", products } })
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  await expect(chosenProducts(page)).toHaveText(["Sheet", "Towel", "Apron"])
  const sheet = chosenProduct(page, "Sheet")
  await sheet.focus()

  for (const [key, order] of [
    ["Space", ["Towel", "Sheet", "Apron"]],
    ["Enter", ["Towel", "Apron", "Sheet"]],
  ] as const) {
    await page.keyboard.press("Space")
    await page.keyboard.press("ArrowRight")
    await page.keyboard.down(key)
    await expect(chosenProducts(page)).toHaveText(order)
    await expect(sheet).toBeFocused()
    // Each one after the first is a repeat: the menu would open, and then be used.
    await page.keyboard.down(key)
    await page.waitForTimeout(300)
    await expect(page.getByRole("menu")).toBeHidden()
    await page.keyboard.down(key)
    await page.keyboard.up(key)
    await page.waitForTimeout(300)
    await expect(page.getByRole("menu")).toBeHidden()
    await expect(sheet).toBeFocused()
    await expect(chosenProducts(page)).toHaveText(order)
  }
})

test("a block goes through a long list, which scrolls with it", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, about(...names(25).map(hero)))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(order(page)).toHaveCount(25)
  const room = (await form(page).boundingBox())!
  const end = await form(page).evaluate(
    ({ scrollHeight, clientHeight }) => scrollHeight - clientHeight
  )

  const start = await middleOf(handle(page, "Hero: N1"))
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x, room.y + room.height - 10, { steps: 10 })
  await expect(told(page, "Hero: N1 would be 25 of 25.")).toBeAttached()
  // It is held at the end, and the form does not grow below it. The last place is
  // told a little before the end is reached.
  await expect.poll(() => scrolled(page)).toBeGreaterThan(end - 2)
  await page.waitForTimeout(500)
  expect(await scrolled(page)).toBeLessThan(end + 2)
  await page.mouse.up()
  await expect(order(page).last()).toHaveText(/N1$/)
  await expect(handle(page, "Hero: N1")).toBeInViewport()

  // With the keyboard, it stays in sight all the way.
  await page.keyboard.press("Space")
  for (let place = 24; place >= 1; place--) {
    await page.keyboard.press("ArrowUp")
    await expect(
      told(page, `Hero: N1 would be ${place} of 25.`)
    ).toBeAttached()
  }
  await expect(handle(page, "Hero: N1")).toBeInViewport({ ratio: 1 })
  expect(await scrolled(page)).toBeLessThan(end)
  await page.keyboard.press("Space")
  await expect(order(page).first()).toHaveText(/N1$/)
  await expect(progress(page)).toHaveText("Saved")
  await page.reload()
  await expect(order(page).first()).toHaveText(/N1$/)
})

test("a drag during a save keeps its place, and is saved after it", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, about(hero("A"), hero("B"), hero("C")))
  const [a, b, c] = entry.draft.blocks
  await openAdmin(page, `${PATH}/${entry.id}`)
  const changes = await holdChanges(page)
  await field(page, "Title").fill("New")
  await expect.poll(changes.count).toBe(1)

  // The answer comes while it is held, and after it was put down.
  await dragTo(page, handle(page, "Hero: A"), handle(page, "Hero: C"))
  await expect(told(page, "Hero: A would be 3 of 3.")).toBeAttached()
  await changes.letOneThrough()
  await expect(progress(page)).toHaveText("Saved")
  await expect(told(page, "Hero: A would be 3 of 3.")).toBeAttached()
  await page.mouse.up()
  await expect(order(page)).toHaveText([/B$/, /C$/, /A$/])
  await expect.poll(changes.count).toBe(2)
  await dragTo(page, handle(page, "Hero: C"), handle(page, "Hero: B"))
  await page.mouse.up()
  await expect(order(page)).toHaveText([/C$/, /B$/, /A$/])
  await changes.letOneThrough()
  await changes.letOneThrough()

  await expect(progress(page)).toHaveText("Saved")
  expect(changes.count()).toBe(3)
  await expect(order(page)).toHaveText([/C$/, /B$/, /A$/])
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.title).toBe("New")
  expect(draft.blocks).toEqual([c, b, a])
})

test("in a language nothing can be dragged", async ({ page, get, post }) => {
  await setLocales(get, post, "de-DE")
  const { entry } = await post(ENTRIES, about(hero("A"), faq("B", "C")))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(handle(page, "Hero: A")).toBeVisible()
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await toggle(page, "FAQ: Help").click()
  await expect(questionTitles(page)).toHaveText(["B", "C"])
  await expect(
    editor(page).getByRole("button", { name: /^Move / })
  ).toHaveCount(0)
})

test.describe("with a finger", () => {
  test.use({ hasTouch: true, viewport: PHONE })

  test("a block is dragged by its handle, and a swipe scrolls the list", async ({
    page,
    post,
  }) => {
    const { entry } = await post(ENTRIES, about(...names(15).map(hero)))
    await openAdmin(page, `${PATH}/${entry.id}`)
    expect(await tapHeight(handle(page, "Hero: N1"))).toBeGreaterThanOrEqual(44)
    const sent = watchChanges(page)

    // Over the name of a block, which is most of its bar.
    const swipe = await putFinger(page, await middleOf(order(page).nth(5)))
    await swipe.moveBy(0, -200)
    await swipe.lift()
    await expect.poll(() => scrolled(page)).toBeGreaterThan(100)
    await expect(order(page).first()).toHaveText(/N1$/)
    await page.waitForTimeout(1_000)
    expect(sent).toEqual([])

    await handle(page, "Hero: N1").scrollIntoViewIfNeeded()
    const before = await scrolled(page)
    const first = await middleOf(handle(page, "Hero: N1"))
    const third = await middleOf(handle(page, "Hero: N3"))
    const finger = await putFinger(page, first)
    await finger.moveBy(0, third.y - first.y)
    await expect(told(page, "Hero: N1 would be 3 of 15.")).toBeAttached()
    await finger.lift()
    await expect(order(page).nth(2)).toHaveText(/N1$/)
    expect(await scrolled(page)).toBe(before)
    await expect(progress(page)).toHaveText("Saved, not published")
    expect(sent).toHaveLength(1)
    await page.reload()
    await expect(order(page).nth(2)).toHaveText(/N1$/)
  })

  test("the list stays where it is when its first row in sight is moved", async ({
    page,
    post,
  }) => {
    const { entry } = await post(ENTRIES, about(...names(15).map(hero)))
    await openAdmin(page, `${PATH}/${entry.id}`)
    const first = handle(page, "Hero: N1")
    await expect(first).toBeVisible()
    // The top of the row is out of sight, so the browser holds on to the next one.
    await first.evaluate((element) => {
      const scroller = element.closest(".sfs-editor-body")!
      const row = element.closest("li")!
      scroller.scrollTop +=
        row.getBoundingClientRect().top - scroller.getBoundingClientRect().top + 10
    })
    const before = await scrolled(page)
    expect(before).toBeGreaterThan(0)

    const from = await middleOf(first)
    const to = await middleOf(handle(page, "Hero: N3"))
    const finger = await putFinger(page, from)
    await finger.moveBy(0, to.y - from.y)
    await expect(told(page, "Hero: N1 would be 3 of 15.")).toBeAttached()
    await finger.lift()
    await expect(order(page).nth(2)).toHaveText(/N1$/)
    await expect(progress(page)).toHaveText("Saved, not published")
    expect(await scrolled(page)).toBe(before)
  })

  test("a product is held first, and a swipe or a tap on it does not move it", async ({
    page,
    post,
    makeProducts,
  }) => {
    const products = await makeProducts("Sheet", "Towel", "Apron")
    const { entry } = await post(
      ENTRIES,
      about(
        { type: "product_grid", fields: { heading: "New", products } },
        ...names(10).map(hero)
      )
    )
    await openAdmin(page, `${PATH}/${entry.id}`)
    await toggle(page, "Product grid: New").click()
    const chosen = ["Sheet", "Towel", "Apron"]
    await expect(chosenProducts(page)).toHaveText(chosen)
    await chosenProduct(page, "Sheet").scrollIntoViewIfNeeded()

    const before = await scrolled(page)
    const swipe = await putFinger(page, await middleOf(chosenProduct(page, "Sheet")))
    await swipe.moveBy(0, -150)
    await swipe.lift()
    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 50)
    await expect(page.getByRole("menu")).toBeHidden()
    await expect(chosenProducts(page)).toHaveText(chosen)

    // While the list still glides, a tap only stops it, and the browser sends no click.
    await expect(async () => {
      const at = await scrolled(page)
      await page.waitForTimeout(100)
      expect(await scrolled(page)).toBe(at)
    }).toPass()
    await chosenProduct(page, "Sheet").tap()
    await expect(page.getByRole("menuitem", { name: "Remove" })).toBeVisible()
    await page.keyboard.press("Escape")

    const from = await middleOf(chosenProduct(page, "Sheet"))
    const to = await middleOf(chosenProduct(page, "Apron"))
    const finger = await putFinger(page, from)
    await expect(told(page, "Sheet is picked up. It is 1 of 3.")).toBeAttached()
    await finger.moveBy(to.x - from.x, to.y - from.y)
    await expect(told(page, "Sheet would be 3 of 3.")).toBeAttached()
    await finger.lift()
    await expect(chosenProducts(page)).toHaveText(["Towel", "Apron", "Sheet"])
    await expect(page.getByRole("menu")).toBeHidden()
  })
})
