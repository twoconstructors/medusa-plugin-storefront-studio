/** The editor of a content type that the store adds, and links to its entries. */
import type { Page } from "@playwright/test"
import { alert, button, close, editor, ENTRIES, expectExamples, expectLive, field, liveMessage, PATH, progress, publishPage, startingWith, summary, tab } from "./editor"
import { item, PATH as MENUS, test } from "./menus"
import { changeShopType, makeShop, SHOP, SHOPS, SHOP_ADDRESS } from "./shops"
import { expect, openAdmin, setLocales, signIn, titles } from "./test"

const DE = "de-DE"
const since = (page: Page) => editor(page).getByLabel(/^Open since/)
const hours = (page: Page) =>
  editor(page).getByRole("group", { name: /^Opening hours/ })
const rows = (page: Page) =>
  hours(page).getByRole("heading", { level: 4 }).getByRole("button")
const draftOf = async (
  get: (path: string) => Promise<any>,
  page: Page
): Promise<any> =>
  (await get(`${ENTRIES}/${page.url().split("/").pop()!.split("?")[0]}`)).entry
    .draft

async function chooseLanguage(page: Page, name: RegExp) {
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name }).click()
}

test("an entry is made with its own fields, a list and a block, and published", async ({
  page,
  get,
}) => {
  await openAdmin(page, `${SHOPS}/create`)
  await expect(field(page, "Title")).toBeFocused()
  // We don’t know what the addresses of a store’s own type are like.
  await expectExamples(page, "Give the shop location a title", null)
  await field(page, "Title").fill("Riga")
  await expect(field(page, "Address")).toHaveValue("/riga")
  // What visitors see is under Content, above the blocks.
  const labels = await editor(page)
    .getByRole("tabpanel")
    .locator("label, .sfs-list > span, h2")
    .allInnerTexts()
  expect(labels.map((text) => text.replace(/\s*\(optional\)/, ""))).toEqual([
    "Title",
    "Address",
    "Street address",
    "Phone",
    "Open since",
    "Photo",
    "Summary",
    "Opening hours",
    "Blocks",
  ])

  await publishPage(page)
  await expect(
    editor(page).getByRole("region", { name: /^Fix 1 thing/ })
  ).toContainText("Add a street address")
  await editor(page)
    .getByRole("region", { name: /^Fix 1 thing/ })
    .getByRole("button")
    .click()
  await expect(field(page, "Street address")).toBeFocused()
  await page.keyboard.type("Brīvības iela 1")

  await button(page, "Add days").click()
  await field(page, "Days").fill("Mon to Fri")
  await field(page, "Hours").fill("10 to 18")
  await button(page, "Add days").click()
  await field(page, "Days").last().fill("Sat")
  await expect(rows(page)).toHaveText(["Mon to Fri", "Sat"])
  // Closed, it also has the hours beside the days, and is called by the days.
  await rows(page).first().click()
  await expect(rows(page)).toHaveText(["Mon to Fri10 to 18", "Sat"])
  await expect(rows(page).first()).toHaveAccessibleName("Mon to Fri 10 to 18")
  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: /^Hero/ })
    .click()
  await field(page, "Heading").fill("Visit us")
  await expect(progress(page)).toHaveText("Saved")
  await expect(page).toHaveURL(SHOP_ADDRESS)

  await tab(page, "Settings").click()
  await expect(
    editor(page).getByRole("heading", { name: /^Search engines/ })
  ).toBeVisible()
  await field(page, "Title").fill("Our shop in Riga")
  await button(page, "Publish").click()
  await expect(summary(page)).toContainText("This shop location goes live")
  await expect(summary(page)).toContainText(
    "/locations/rigaWhere visitors find it"
  )
  await summary(page).getByRole("button", { name: "Publish" }).click()
  await expectLive(page, "Riga")
  await expect(
    liveMessage(page, "Riga").getByRole("link", { name: "Open shop location" })
  ).toHaveAttribute(
    "href",
    `${process.env.BROWSER_TEST_STOREFRONT_URL}/locations/riga`
  )
  await expect(editor(page).locator(".sfs-preview-address")).toContainText(
    "/locations/riga"
  )
  expect(await draftOf(get, page)).toMatchObject({
    title: "Riga",
    fields: {
      address: "Brīvības iela 1",
      seo_title: "Our shop in Riga",
      hours: [
        { fields: { days: "Mon to Fri", hours: "10 to 18" } },
        { fields: { days: "Sat", hours: "" } },
      ],
    },
    blocks: [{ type: "hero" }],
  })

  await close(page)
  await expect(page).toHaveURL(`/app${SHOPS}`)
  await expect(titles(page)).toHaveText(["Riga"])
})

test("its own list is moved, emptied and undone", async ({ page, post, get }) => {
  const id = await makeShop(post, "Riga", {
    fields: {
      hours: ["Mon", "Tue"].map((days) => ({ fields: { days } })),
    },
  })
  await openAdmin(page, `${SHOPS}/${id}`)
  await expect(rows(page)).toHaveText(["Mon", "Tue"])
  await rows(page).first().focus()
  await page.keyboard.press("Alt+ArrowDown")
  await expect(rows(page)).toHaveText(["Tue", "Mon"])
  // An item has its menu and its bin while it is open.
  await expect(button(page, "Remove Days: Mon")).toHaveCount(0)
  await rows(page).last().click()
  await button(page, "Remove Days: Mon").click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click()
  await expect(rows(page)).toHaveText(["Tue"])

  // From another tab, an undo leads back to where the change was.
  await tab(page, "Settings").click()
  await button(page, "Undo").click()
  await expect(rows(page)).toHaveText(["Tue", "Mon"])
  await expect(rows(page).last()).toBeFocused()
  await button(page, "Undo").click()
  await expect(rows(page)).toHaveText(["Mon", "Tue"])
  await expect(progress(page)).toHaveText("Saved")
  expect((await draftOf(get, page)).fields.hours).toMatchObject([
    { fields: { days: "Mon" } },
    { fields: { days: "Tue" } },
  ])
})

test("a date is a day, which can be cleared and is never half stored", async ({
  page,
  post,
  get,
}) => {
  const id = await makeShop(post, "Riga")
  await openAdmin(page, `${SHOPS}/${id}`)
  const stored = async () => (await draftOf(get, page)).fields.opened_on
  await since(page).focus()
  await page.keyboard.type("03152020")
  await expect(since(page)).toHaveValue("2020-03-15")
  await expect.poll(stored).toBe("2020-03-15")

  await since(page).focus()
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await field(page, "Phone").focus()
  await expect(
    editor(page).getByText(/^This isn’t a whole date/)
  ).toBeVisible()

  await since(page).focus()
  for (const key of ["Backspace", "Tab", "Backspace", "Tab", "Backspace"]) {
    await page.keyboard.press(key)
  }
  await field(page, "Phone").focus()
  await expect(
    editor(page).getByText(/^This isn’t a whole date/)
  ).toHaveCount(0)
  await expect.poll(stored).toBe("")
})

test("its texts are translated, also those in its list", async ({
  page,
  post,
  get,
}) => {
  await setLocales(get, post, DE)
  try {
    const id = await makeShop(post, "Riga", {
      fields: {
        summary: "By the park",
        hours: [{ fields: { days: "Mon", hours: "10 to 18" } }],
      },
    })
    await openAdmin(page, `${SHOPS}/${id}`)
    await chooseLanguage(page, /^German/)
    // An address and a date are the same in every language.
    await expect(since(page)).toHaveCount(0)
    await field(page, "Title").fill("Riga (Laden)")
    await field(page, "Summary").fill("Am Park")
    await rows(page).first().click()
    await field(page, "Days").fill("Mo")
    await expect(rows(page)).toHaveText(["Mo"])
    await expect(progress(page)).toHaveText("Saved")
    expect(await draftOf(get, page)).toMatchObject({
      translations: {
        [DE]: {
          title: { value: "Riga (Laden)" },
          fields: { summary: { value: "Am Park" } },
        },
      },
      fields: { hours: [{ translations: { [DE]: { days: { value: "Mo" } } } }] },
    })
  } finally {
    await setLocales(get, post)
  }
})

test("links and menus lead to an entry, by the name of its type", async ({
  page,
  post,
  get,
  makeMenu,
}) => {
  const shop = await makeShop(post, "Riga")
  await makeShop(post, "Tallinn")
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "Visit us",
    slug: "visit",
    blocks: [{ type: "hero", fields: { heading: "Visit", button_label: "Go" } }],
  })
  await openAdmin(page, `${PATH}/${entry.id}`)
  await button(page, "Open Hero: Visit").click()
  await button(page, "Choose what it leads to: Button link").click()
  const drawer = page.getByRole("dialog", { name: "Choose a link" })
  await drawer.getByRole("combobox", { name: "Links to" }).click()
  await expect(page.getByRole("option")).toHaveText([
    "Page",
    "Post",
    "Post category",
    "Product",
    "Collection",
    "Product category",
    "Shop location",
    "Web address",
  ])
  await page.getByRole("option", { name: "Shop location" }).click()
  await expect(
    drawer.getByRole("button", { name: "Save" })
  ).toHaveAccessibleDescription("Choose one of the shop locations.")
  const search = drawer.getByRole("searchbox", { name: "Shop location" })
  await expect(search).toHaveAttribute("placeholder", "Search shop locations")
  await search.fill("rig")
  await drawer.getByRole("button", { name: startingWith("Riga") }).click()
  await expect(drawer).toContainText("Not published, so visitors don’t see it yet")
  await drawer.getByRole("button", { name: "Save" }).click()

  const card = editor(page).locator(".sfs-link-card")
  await expect(card).toContainText("Riga")
  await expect(card).toContainText("Shop location")
  await expect(progress(page)).toHaveText("Saved")
  expect((await draftOf(get, page)).blocks[0].fields.button_link).toBe(
    `${SHOP}:${shop}`
  )

  const menu = await makeMenu("Main menu", {
    items: [item("", `${SHOP}:${shop}`)],
  })
  await page.goto(`/app${MENUS}/${menu}`)
  const row = page.locator(".sfs-menu-item")
  await expect(row).toContainText("Riga")
  await expect(row).toContainText("/locations/riga")
  await expect(row.locator(".sfs-menu-kind")).toHaveText("Shop location")
  await page.goto(`/app${PATH}/${entry.id}`)

  // The entry is gone, and its link says so.
  await page.request.delete(`${ENTRIES}/${shop}`, {
    headers: await signIn(page.request),
  })
  await page.reload()
  await button(page, "Open Hero: Visit").click()
  await expect(card).toContainText("Deleted shop location")
  await expect(editor(page)).toContainText("This shop location doesn’t exist any more")
})

test("a type without blocks has only its fields, and keeps what its definition lost", async ({
  page,
  post,
  sql,
}) => {
  const id = await makeShop(post, "Riga", {
    blocks: [{ type: "testimonial", fields: { quote: "Lovely" } }],
  })
  await sql(
    `update storefront_studio_entry_version
     set content = jsonb_set(content, '{fields,fax}', '"+371 1"')
     where entry_id = $1`,
    [id]
  )
  await changeShopType(page, (type) => {
    type.has_blocks = false
    type.fields = type.fields.filter(
      ({ name }: { name: string }) => !/^(seo_|hide_)/.test(name)
    )
  })
  await openAdmin(page, `${SHOPS}/${id}`)
  await expect(field(page, "Phone")).toBeVisible()
  // One from when the type had blocks can only go.
  await expect(editor(page)).toContainText("TestimonialNo longer possible here")
  await button(page, "Testimonial actions").click()
  await expect(
    page.getByRole("menuitem", { name: "Duplicate" })
  ).toBeDisabled()
  await page.getByRole("menuitem", { name: "Remove" }).click()
  await page.getByRole("alertdialog").getByRole("button").last().click()
  await expect(tab(page, "Content")).toBeFocused()
  await expect(
    editor(page).getByRole("heading", { name: "Blocks" })
  ).toHaveCount(0)
  await expect(button(page, "Add block")).toHaveCount(0)
  // The preview needs no block to be of use.
  await expect(editor(page).getByText("Blocks you add show up here.")).toHaveCount(0)
  const fax = editor(page).getByRole("group", { name: "Fax" })
  await expect(fax).toContainText("+371 1")
  await fax.getByRole("button", { name: "Take out: Fax" }).click()
  await page.getByRole("alertdialog").getByRole("button").last().click()
  await expect(fax).toHaveCount(0)

  await tab(page, "Settings").click()
  await expect(
    editor(page).getByRole("heading", { name: /^Search engines/ })
  ).toHaveCount(0)
})

test("an entry that is gone, and one of another type, are not opened", async ({
  page,
  post,
}) => {
  const { entry } = await post(ENTRIES, { type: "page", title: "About" })
  await openAdmin(page, `${SHOPS}/${entry.id}`)
  await expect(alert(page)).toContainText("This shop location doesn’t exist")
  await button(page, "Show all shop locations").click()
  await expect(page).toHaveURL(`/app${SHOPS}`)
  await expect(page.getByText("No shop locations yet")).toBeVisible()
})
