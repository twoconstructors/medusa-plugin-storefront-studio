import { expect, fillLogin, test, titles } from "./test"

/** All of the Pages list in one go, from Medusa's menu to what visitors get. */
test("an editor replaces the homepage and cleans up", async ({
  page,
  post,
  request,
}) => {
  const { sales_channel: shop } = await post("/admin/sales-channels", {
    name: "Shop",
  })
  const { api_key } = await post("/admin/api-keys", {
    title: "Shop",
    type: "publishable",
  })
  await post(`/admin/api-keys/${api_key.id}/sales-channels`, {
    add: [shop.id],
  })
  for (const title of ["Home", "Winter home", "Contact"]) {
    const { entry } = await post("/admin/content/entries", {
      type: "page",
      title,
      slug: title.toLowerCase().replace(" ", "-"),
    })
    await post(`/admin/content/entries/${entry.id}/publish`, { revision: 1 })
  }
  await post("/admin/content/entries", { type: "page", title: "Summer sale" })
  /** What the shop's storefront gets. */
  const visit = async (path: string) => {
    const answer = await request.get(`/store/content/${path}`, {
      headers: { "x-publishable-api-key": api_key.token },
    })
    return answer.ok() ? (await answer.json()).entry.title : answer.status()
  }
  const choose = async (title: string, action: string) => {
    await page
      .getByRole("button", { name: `Actions for ${title}`, exact: true })
      .click()
    await page.getByRole("menuitem", { name: action }).click()
  }
  const setHomepage = page.getByRole("button", { name: "Set homepage" })
  const dialog = page.getByRole("dialog")
  const prompt = page.getByRole("alertdialog")

  await page.goto("/app/login")
  await fillLogin(page)
  await page
    .getByRole("complementary")
    .getByRole("link", { name: "Storefront" })
    .click()
  await expect(titles(page)).toHaveText([
    "Summer sale",
    "Contact",
    "Winter home",
    "Home",
  ])
  expect(await visit("home")).toBe(404)

  // The default for every channel, and then the shop's own.
  await choose("Home", "Set as homepage")
  await expect(dialog).toContainText("There is none now")
  await setHomepage.click()
  await expect(dialog).toBeHidden()
  expect(await visit("home")).toBe("Home")

  await choose("Winter home", "Set as homepage")
  await page.getByRole("radio", { name: "Only some sales channels" }).click()
  await page.getByRole("checkbox", { name: "Shop", exact: true }).click()
  await setHomepage.click()
  await expect(dialog).toBeHidden()
  await expect(
    page.getByRole("img", { name: "Homepage for Shop" })
  ).toBeVisible()
  expect(await visit("home")).toBe("Winter home")

  // The shop needs its homepage, so the page cannot be taken offline.
  await page
    .getByRole("button", { name: "Actions for Winter home", exact: true })
    .click()
  const unpublish = page.getByRole("menuitem", { name: "Unpublish" })
  await expect(unpublish).toBeDisabled()
  await expect(unpublish).toContainText(
    "This page is a homepage. Set another homepage first."
  )
  await page.keyboard.press("Escape")

  // Winter is over: the shop shows the default again, and the page can go.
  await choose("Winter home", "Set as homepage")
  await page.getByRole("checkbox", { name: "Shop", exact: true }).click()
  await setHomepage.click()
  await expect(dialog).toBeHidden()
  expect(await visit("home")).toBe("Home")

  await choose("Winter home", "Duplicate")
  await expect(titles(page).first()).toHaveText("Winter home (copy)")
  await choose("Winter home", "Unpublish")
  await prompt.getByRole("button", { name: "Unpublish" }).click()
  await expect(prompt).toBeHidden()
  expect(await visit("entries/page/winter-home")).toBe(404)

  // Found among the drafts and by its title, and deleted there.
  await page.getByRole("button", { name: "Add filter" }).click()
  await page.getByRole("menuitem", { name: "Status" }).click()
  await page.getByRole("button", { name: "Draft", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(titles(page)).toHaveText([
    "Winter home (copy)",
    "Summer sale",
    "Winter home",
  ])
  const search = page.getByRole("searchbox", { name: "Search" })
  await search.fill("winter")
  await expect(titles(page)).toHaveText(["Winter home (copy)", "Winter home"])
  await choose("Winter home", "Delete")
  await prompt.getByRole("textbox").fill("Winter home")
  await prompt.getByRole("button", { name: "Delete" }).click()
  await expect(titles(page)).toHaveText(["Winter home (copy)"])
  await search.fill("")
  await expect(titles(page)).toHaveText(["Winter home (copy)", "Summer sale"])
  await page.getByRole("button", { name: "Clear all" }).click()
  await expect(titles(page)).toHaveText([
    "Winter home (copy)",
    "Summer sale",
    "Contact",
    "Home",
  ])
  expect(await visit("home")).toBe("Home")
  expect(await visit("entries/page/contact")).toBe("Contact")
})
