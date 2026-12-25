import type { Page } from "@playwright/test"
import { expect, openAdmin, PHONE, test, titles } from "./test"

const PATH = "/storefront/pages"
const DEFAULT = "Default Sales Channel"

type Post = (path: string, body: object) => Promise<any>

const create = async (post: Post, title: string, more: object = {}) =>
  (
    await post("/admin/content/entries", {
      type: "page",
      title,
      slug: title.toLowerCase().replaceAll(" ", "-"),
      ...more,
    })
  ).entry.id as string

async function createLive(post: Post, title: string, more: object = {}) {
  const id = await create(post, title, more)
  await post(`/admin/content/entries/${id}/publish`, { revision: 1 })
  return id
}

const createChannel = async (post: Post, name: string) =>
  (await post("/admin/sales-channels", { name })).sales_channel.id as string

const place = (post: Post, entry_id: string, sales_channel_id: string | null) =>
  post("/admin/content/placements", {
    role: "homepage",
    entry_id,
    sales_channel_id,
  })

/** What is stored: the page of each channel, with "" for the default. */
async function storedHomepages(sql: (query: string) => Promise<any[]>) {
  const rows = await sql(
    `select coalesce(sales_channel_id, '') as channel, entry_id
     from storefront_studio_placement where deleted_at is null`
  )
  return Object.fromEntries(rows.map((row) => [row.channel, row.entry_id]))
}

const actions = (page: Page, title: string) =>
  page.getByRole("button", { name: `Actions for ${title}`, exact: true })
const item = (page: Page, name: string) => page.getByRole("menuitem", { name })
const house = (page: Page, title: string) =>
  page
    .getByRole("row")
    .filter({ has: actions(page, title) })
    .getByRole("img", { name: /homepage/i })

async function choose(page: Page, title: string, action: string) {
  await actions(page, title).click()
  await item(page, action).click()
}

/** Opens the homepage dialog of a page, once it has loaded. */
async function openHomepage(page: Page, title: string) {
  await choose(page, title, "Set as homepage")
  const dialog = page.getByRole("dialog", { name: `Set ${title} as homepage` })
  await expect(dialog.getByRole("radio").first()).toBeVisible()
  return dialog
}

test("a duplicate appears in the list", async ({ page, post }) => {
  await create(post, "About")
  await openAdmin(page, PATH)

  await actions(page, "About").click()
  await expect(page.getByRole("menuitem")).toHaveText([
    "Edit",
    /^Open live page/,
    "Duplicate",
    /^Set as homepage/,
    /^Unpublish/,
    "Delete",
  ])
  await item(page, "Duplicate").click()

  await expect(titles(page)).toHaveText(["About (copy)", "About"])
  await expect(page.getByRole("row").nth(1)).toContainText("/about-copy")
  await expect(page.getByText("About (copy) was created")).toBeVisible()
  await expect(actions(page, "About")).toBeFocused()
})

test("a duplicate that fails says so", async ({ page, post }) => {
  await create(post, "About")
  await page.route("**/duplicate", (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await openAdmin(page, PATH)

  await choose(page, "About", "Duplicate")

  await expect(page.getByText("About could not be duplicated")).toBeVisible()
  await expect(
    page.getByText("Check your connection and try again.")
  ).toBeVisible()
  await expect(titles(page)).toHaveText(["About"])
})

test("the default homepage is set and replaced", async ({
  page,
  post,
  sql,
}) => {
  const home = await createLive(post, "Home")
  const about = await createLive(post, "About")
  await openAdmin(page, PATH)

  let dialog = await openHomepage(page, "Home")
  const byDefault = () =>
    dialog.getByRole("radio", { name: "Default homepage" })
  const save = () => dialog.getByRole("button", { name: "Set homepage" })
  await expect(byDefault()).toBeChecked()
  await expect(dialog).toContainText("There is none now")
  await save().click()

  await expect(dialog).toBeHidden()
  await expect(house(page, "Home")).toHaveAccessibleName("Default homepage")
  await expect(house(page, "About")).toBeHidden()
  expect(await storedHomepages(sql)).toEqual({ "": home })

  dialog = await openHomepage(page, "About")
  await expect(byDefault()).toHaveAccessibleDescription(
    "Used by every sales channel that doesn’t have its own. Now: Home"
  )
  await save().click()

  await expect(house(page, "About")).toBeVisible()
  await expect(house(page, "Home")).toBeHidden()
  expect(await storedHomepages(sql)).toEqual({ "": about })

  // It can only be replaced, so there is nothing to change.
  dialog = await openHomepage(page, "About")
  await expect(byDefault()).toBeChecked()
  await expect(dialog).toContainText(
    "To change that, set another page as the default"
  )
  await expect(save()).toBeDisabled()
  await dialog.getByRole("radio", { name: "Only some" }).click()
  await expect(dialog).toContainText("This page also stays the default.")
  await expect(save()).toBeDisabled()
})

test("a channel's homepage is set, replaced and given back", async ({
  page,
  post,
  sql,
}) => {
  const shop = await createChannel(post, "Shop")
  const home = await createLive(post, "Home")
  const wholesale = await createLive(post, "Wholesale home")
  const winter = await createLive(post, "Winter")
  await place(post, home, null)
  await openAdmin(page, PATH)
  const requests: string[] = []
  page.on("request", (request) => {
    if (request.method() !== "GET") {
      requests.push(request.method())
    }
  })

  let dialog = await openHomepage(page, "Wholesale home")
  const channel = (name: string) =>
    dialog.getByRole("checkbox", { name, exact: true })
  const save = () => dialog.getByRole("button", { name: "Set homepage" })
  await dialog.getByRole("radio", { name: "Only some" }).click()
  await expect(channel(DEFAULT)).toHaveAccessibleDescription(
    "Now shows Home (default)"
  )
  await expect(save()).toBeDisabled()
  await channel("Shop").click()
  await save().click()

  await expect(house(page, "Wholesale home")).toHaveAccessibleName(
    "Homepage for Shop"
  )
  await expect(house(page, "Home")).toHaveAccessibleName("Default homepage")
  expect(await storedHomepages(sql)).toEqual({ "": home, [shop]: wholesale })
  expect(requests).toEqual(["POST"])

  dialog = await openHomepage(page, "Winter")
  await dialog.getByRole("radio", { name: "Only some" }).click()
  await expect(channel("Shop")).toHaveAccessibleDescription(
    "Now shows Wholesale home"
  )
  await channel("Shop").click()
  await expect(channel("Shop")).toHaveAccessibleDescription(
    "Now shows Wholesale home. It stays published at /wholesale-home."
  )
  await save().click()

  await expect(house(page, "Winter")).toBeVisible()
  await expect(house(page, "Wholesale home")).toBeHidden()
  expect(await storedHomepages(sql)).toEqual({ "": home, [shop]: winter })

  // Given back, the channel shows the default again.
  requests.length = 0
  dialog = await openHomepage(page, "Winter")
  await expect(channel("Shop")).toBeChecked()
  await expect(channel("Shop")).toHaveAccessibleDescription(
    "Now shows this page"
  )
  await channel("Shop").click()
  await expect(channel("Shop")).toHaveAccessibleDescription(
    "Now shows this page. Will show Home (default)."
  )
  await save().click()

  // Until then, everything behind the dialog counts as hidden.
  await expect(dialog).toBeHidden()
  await expect(house(page, "Winter")).toBeHidden()
  expect(await storedHomepages(sql)).toEqual({ "": home })
  expect(requests).toEqual(["DELETE"])
})

test("one page is the default and a channel's own", async ({ page, post }) => {
  const shop = await createChannel(post, "Shop")
  const home = await createLive(post, "Home")
  await place(post, home, null)
  await place(post, home, shop)
  await openAdmin(page, PATH)

  await expect(house(page, "Home")).toHaveAccessibleName(
    "Default homepage, and homepage for Shop"
  )
  await house(page, "Home").hover()
  await expect(page.getByRole("tooltip")).toHaveText(
    "Default homepage, and homepage for Shop"
  )
})

test("when the second of two requests fails, the dialog says what changed", async ({
  page,
  post,
  sql,
}) => {
  const shop = await createChannel(post, "Shop")
  const web = await createChannel(post, "Web")
  const home = await createLive(post, "Home")
  const about = await createLive(post, "About")
  await place(post, home, null)
  await openAdmin(page, PATH)
  let failing = true
  await page.route("**/admin/content/placements", async (route) => {
    const body = route.request().postDataJSON()
    if (failing && body?.sales_channel_id === web) {
      await route.fulfill({ status: 500, json: {} })
    } else {
      await route.continue()
    }
  })

  const dialog = await openHomepage(page, "About")
  const channel = (name: string) =>
    dialog.getByRole("checkbox", { name, exact: true })
  const save = dialog.getByRole("button", { name: "Set homepage" })
  await dialog.getByRole("radio", { name: "Only some" }).click()
  await channel("Shop").click()
  await channel("Web").click()
  await save.click()

  const alert = dialog.getByRole("alert")
  await expect(alert).toContainText("Changed: Shop.")
  await expect(alert).toContainText(
    "Not changed: Web. Check your connection and try again."
  )
  await expect(alert).toBeFocused()
  await expect(channel("Shop")).toBeChecked()
  await expect(channel("Shop")).toHaveAccessibleDescription(
    "Now shows this page"
  )
  await expect(channel("Web")).not.toBeChecked()
  await expect(channel("Web")).toHaveAccessibleDescription(
    "Now shows Home (default)"
  )
  expect(await storedHomepages(sql)).toEqual({ "": home, [shop]: about })

  // The rest can be tried again.
  failing = false
  await channel("Web").click()
  await save.click()
  await expect(dialog).toBeHidden()
  await expect(house(page, "About")).toHaveAccessibleName(
    "Homepage for Shop, Web"
  )
  expect(await storedHomepages(sql)).toEqual({
    "": home,
    [shop]: about,
    [web]: about,
  })
})

test("a draft can be neither a homepage nor unpublished", async ({
  page,
  post,
}) => {
  await create(post, "Winter")
  await openAdmin(page, PATH)

  await actions(page, "Winter").click()

  await expect(item(page, "Set as homepage")).toBeDisabled()
  await expect(item(page, "Set as homepage")).toContainText(
    "Only a published page can be a homepage."
  )
  await expect(item(page, "Unpublish")).toBeDisabled()
  await expect(item(page, "Unpublish")).toContainText(
    "This page isn’t published."
  )
  await expect(item(page, "Delete")).toBeEnabled()
})

test("only the channels that the live page is in can be chosen", async ({
  page,
  post,
}) => {
  const shop = await createChannel(post, "Shop")
  const web = await createChannel(post, "Web")
  const id = await createLive(post, "About", { sales_channel_ids: [shop] })
  // The draft is in other channels already, which does not count yet.
  await post(`/admin/content/entries/${id}`, {
    revision: 1,
    title: "About",
    slug: "about",
    sales_channel_ids: [web],
  })
  await openAdmin(page, PATH)

  const dialog = await openHomepage(page, "About")

  await expect(
    dialog.getByRole("radio", { name: "Default homepage" })
  ).toBeDisabled()
  await expect(dialog).toContainText(
    "Only a page that is published in all sales channels can be the default."
  )
  await expect(dialog.getByRole("radio", { name: "Only some" })).toBeChecked()
  const channel = (name: string) =>
    dialog.getByRole("checkbox", { name, exact: true })
  await expect(channel("Shop")).toBeEnabled()
  await expect(channel(DEFAULT)).toBeDisabled()
  await expect(channel("Web")).toBeDisabled()
  await expect(channel("Web")).toHaveAccessibleDescription(
    "This page isn’t published in this sales channel. Has no homepage now."
  )
  await channel("Shop").click()
  await dialog.getByRole("button", { name: "Set homepage" }).click()
  await expect(house(page, "About")).toHaveAccessibleName("Homepage for Shop")
})

test("a homepage can be neither unpublished nor deleted", async ({
  page,
  post,
}) => {
  await place(post, await createLive(post, "Home"), null)
  await openAdmin(page, PATH)

  await actions(page, "Home").click()

  for (const name of ["Unpublish", "Delete"]) {
    await expect(item(page, name)).toBeDisabled()
    await expect(item(page, name)).toContainText(
      "This page is a homepage. Set another homepage first."
    )
  }
  await expect(item(page, "Set as homepage")).toBeEnabled()
})

for (const action of ["Unpublish", "Delete"]) {
  test(`${action} says so when the page became a homepage elsewhere`, async ({
    page,
    post,
  }) => {
    const id = await createLive(post, "Home")
    await openAdmin(page, PATH)
    await expect(titles(page)).toHaveText(["Home"])
    await place(post, id, null)

    await choose(page, "Home", action)
    const dialog = page.getByRole("alertdialog", { name: `${action} Home?` })
    if (action === "Delete") {
      await dialog.getByLabel("Type Home to confirm").fill("Home")
    }
    await dialog.getByRole("button", { name: action }).click()

    const alert = dialog.getByRole("alert")
    await expect(alert).toHaveText(
      "This page is a homepage. Set another homepage first."
    )
    await expect(alert).toBeFocused()

    // The list knows it now too.
    await dialog.getByRole("button", { name: "Cancel" }).click()
    await expect(house(page, "Home")).toBeVisible()
    await actions(page, "Home").click()
    await expect(item(page, action)).toBeDisabled()
  })
}

test("unpublishing names the live address, not the draft's", async ({
  page,
  post,
}) => {
  const id = await createLive(post, "About")
  await post(`/admin/content/entries/${id}`, {
    revision: 1,
    title: "About us",
    slug: "about-us",
  })
  await openAdmin(page, PATH)

  await choose(page, "About us", "Unpublish")
  const dialog = page.getByRole("alertdialog", { name: "Unpublish About us?" })

  await expect(dialog).toContainText("“page not found” at /about, in every")
  await expect(dialog).not.toContainText("/about-us")
  await dialog.getByRole("button", { name: "Unpublish" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("row").nth(1)).toContainText("Draft")
  await expect(titles(page)).toHaveText(["About us"])
})

test("a page is deleted only when its title is typed", async ({
  page,
  post,
}) => {
  await create(post, "About  us ", { slug: "about-us" })
  await createLive(post, "Contact")
  await openAdmin(page, PATH)

  await choose(page, "Contact", "Delete")
  const dialog = page.getByRole("alertdialog")
  const remove = dialog.getByRole("button", { name: "Delete" })
  await expect(dialog).toContainText("Visitors will get “page not found”")
  await expect(dialog.getByRole("textbox")).toBeFocused()
  await expect(remove).toBeDisabled()
  for (const wrong of ["contact", "Contac", " "]) {
    await dialog.getByLabel("Type Contact to confirm").fill(wrong)
    await expect(remove).toBeDisabled()
    await page.keyboard.press("Enter")
  }
  await dialog.getByRole("textbox").fill("Contact")
  await remove.click()
  await expect(titles(page)).toHaveText(["About us"])

  // Typed as the browser shows it, and confirmed with the keyboard.
  await choose(page, "About us", "Delete")
  await expect(dialog).not.toContainText("Visitors")
  await page.keyboard.type("About us")
  await page.keyboard.press("Enter")
  await expect(page.getByText("No pages yet")).toBeVisible()
})

test("a page without a title is deleted as Untitled", async ({
  page,
  post,
}) => {
  await create(post, "", { slug: "" })
  await openAdmin(page, PATH)

  await choose(page, "Untitled", "Delete")
  const dialog = page.getByRole("alertdialog", { name: "Delete Untitled?" })
  await expect(dialog.getByRole("button", { name: "Delete" })).toBeDisabled()
  await dialog.getByLabel("Type Untitled to confirm").fill("Untitled")
  await dialog.getByRole("button", { name: "Delete" }).click()

  await expect(page.getByText("No pages yet")).toBeVisible()
})

test("the focus returns to the row after each dialog", async ({
  page,
  post,
}) => {
  await createLive(post, "About")
  await createLive(post, "Contact")
  await openAdmin(page, PATH)
  const about = actions(page, "About")
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      await page.keyboard.press(key)
    }
  }
  /** Down to an action, with the keyboard alone. */
  const open = async (action: string, role: "dialog" | "alertdialog") => {
    await expect(about).toBeFocused()
    await press("Enter")
    await expect(item(page, "Edit")).toBeFocused()
    // Where a live page is, is only known a moment later.
    const isLive = await item(page, "Unpublish").isEnabled()
    await expect(item(page, "Open live page")).toBeEnabled({ enabled: isLive })
    for (const name of [
      "Open live page",
      "Duplicate",
      "Set as homepage",
      "Unpublish",
      "Delete",
    ]) {
      if (await item(page, name).isEnabled()) {
        await press("ArrowDown")
        await expect(item(page, name)).toBeFocused()
      }
      if (name === action) {
        break
      }
    }
    await press("Enter")
    await expect(page.getByRole(role)).toBeVisible()
  }

  await about.focus()
  for (const [action, role] of [
    ["Set as homepage", "dialog"],
    ["Unpublish", "alertdialog"],
    ["Delete", "alertdialog"],
  ] as const) {
    await open(action, role)
    await press("Escape")
    await expect(page.getByRole(role)).toBeHidden()
    await expect(about).toBeFocused()
  }

  // Also when the change was made, and the row has moved or changed.
  await open("Unpublish", "alertdialog")
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused()
  await press("Tab", "Enter")
  await expect(page.getByRole("alertdialog")).toBeHidden()
  await expect(page.getByRole("row").filter({ has: about })).toContainText(
    "Draft"
  )
  await expect(about).toBeFocused()

  // The row is gone, so the focus goes to the top of the list.
  await open("Delete", "alertdialog")
  await page.keyboard.type("About")
  await press("Enter")
  await expect(titles(page)).toHaveText(["Contact"])
  await expect(page.locator(":focus")).toHaveText("Pages")
})

test("the dialogs are as wide as drawn, and fit a phone", async ({
  page,
  post,
}) => {
  await createLive(post, "About")
  await openAdmin(page, PATH)
  const dialog = page.getByRole("alertdialog")
  const desktop = page.viewportSize()!

  for (const [action, drawnHeight] of [
    ["Unpublish", 228],
    ["Delete", 264],
  ] as const) {
    for (const { size, width } of [
      { size: desktop, width: 440 },
      { size: PHONE, width: PHONE.width - 32 },
    ]) {
      await page.setViewportSize(size)
      await choose(page, "About", action)
      // It opens with a movement.
      await expect
        .poll(async () => (await dialog.boundingBox())?.width)
        .toBe(width)
      const box = (await dialog.boundingBox())!
      expect(box.x).toBe((size.width - width) / 2)
      if (size === desktop) {
        expect(box.height).toBe(drawnHeight)
      }
      await page.keyboard.press("Escape")
      await expect(dialog).toBeHidden()
    }
  }
})

test("without a connection, a dialog says so and can be closed", async ({
  page,
  post,
  context,
}) => {
  await createLive(post, "About")
  await openAdmin(page, PATH)
  await choose(page, "About", "Unpublish")
  const dialog = page.getByRole("alertdialog")

  await context.setOffline(true)
  await dialog.getByRole("button", { name: "Unpublish" }).click()

  await expect(dialog.getByRole("alert")).toHaveText(
    "Check your connection and try again."
  )
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(actions(page, "About")).toBeFocused()
})

test("homepages that fail to load can be loaded again", async ({
  page,
  post,
}) => {
  const VERSIONS = "**/versions?*"
  await createLive(post, "About")
  await page.route(VERSIONS, (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await openAdmin(page, PATH)

  await choose(page, "About", "Set as homepage")
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("alert")).toContainText(
    "The homepages could not be loaded."
  )
  await expect(
    dialog.getByRole("button", { name: "Set homepage" })
  ).toBeDisabled()

  await page.unroute(VERSIONS)
  await dialog.getByRole("button", { name: "Try again" }).click()
  await expect(
    dialog.getByRole("radio", { name: "Default homepage" })
  ).toBeChecked()
})

test("no homepage can be set before the dialog knows the ones there are", async ({
  page,
  post,
  sql,
}) => {
  const HOMEPAGES = "**/admin/content/placements?*"
  const home = await createLive(post, "Home")
  await createLive(post, "About")
  await place(post, home, null)
  const sent: string[] = []
  page.on("request", (request) => {
    if (
      request.method() !== "GET" &&
      request.url().includes("/admin/content/")
    ) {
      sent.push(request.url())
    }
  })
  await openAdmin(page, PATH)
  const dialog = page.getByRole("dialog")
  /** While the dialog loads, by the button and without it. */
  const cannotSave = async () => {
    await expect(dialog.getByText("Loading homepages")).toBeAttached()
    await expect(
      dialog.getByRole("button", { name: "Set homepage" })
    ).toBeDisabled()
    await dialog
      .locator("form")
      .evaluate((form: HTMLFormElement) => form.requestSubmit())
    // Nothing is left to wait for, so give a wrong request the time to be sent.
    await page.waitForTimeout(500)
    expect(sent).toEqual([])
  }

  /** Holds the answer back until it is called. */
  const hold = async (status: number) => {
    let answer = () => {}
    const isAnswered = new Promise<void>((resolve) => (answer = resolve))
    await page.route(HOMEPAGES, async (route) => {
      await isAnswered
      await (status === 200
        ? route.continue()
        : route.fulfill({ status, json: {} }))
    })
    return answer
  }

  const refuse = await hold(400)
  await choose(page, "About", "Set as homepage")
  await cannotSave()
  refuse()
  await expect(dialog.getByRole("alert")).toBeVisible()
  await page.unroute(HOMEPAGES)

  // The same when it is loaded again.
  const answer = await hold(200)
  await dialog.getByRole("button", { name: "Try again" }).click()
  await cannotSave()
  answer()
  await expect(dialog).toContainText("Now: Home")
  await expect(
    dialog.getByRole("button", { name: "Set homepage" })
  ).toBeEnabled()
  expect(await storedHomepages(sql)).toEqual({ "": home })
})

test("on a phone, a badge says that a page is a homepage", async ({
  page,
  post,
}) => {
  const shop = await createChannel(post, "Shop")
  await place(post, await createLive(post, "Home"), null)
  await place(post, await createLive(post, "Shop home"), shop)
  await createLive(post, "About")
  await page.setViewportSize(PHONE)
  await openAdmin(page, PATH)

  const row = (index: number) => page.locator("tbody").getByRole("row").nth(index)
  await expect(row(0)).not.toContainText(/homepage/i, { useInnerText: true })
  await expect(row(1)).toContainText("Homepage for Shop", {
    useInnerText: true,
  })
  await expect(row(2)).toContainText(/Home\s+Homepage\s+Published/, {
    useInnerText: true,
  })
  await expect(page.getByRole("img", { name: /homepage/i })).toHaveCount(0)

  // The actions are the same as on a computer, and nothing is cut off.
  const box = (await actions(page, "Home").boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
  await openHomepage(page, "Home")
})
