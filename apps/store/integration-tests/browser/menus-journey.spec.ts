/** A header menu, from an empty list to the storefront in two languages. */
import type { Page } from "@playwright/test"
import { ENTRIES, liveMessage, publishSummary } from "./editor"
import { DE, FIRST_CHANNEL, PATH, test } from "./menus"
import { expect, openAdmin } from "./test"

const form = (page: Page) => page.locator(".sfs-menu-editor")
const button = (page: Page, name: string) =>
  form(page).getByRole("button", { name, exact: true })

async function addItem(page: Page, label: string, link: string, levels: number) {
  await button(page, "Add item").click()
  const drawer = page.getByRole("dialog", { name: "Add item" })
  await drawer.getByRole("combobox", { name: "Links to" }).click()
  if (link === "") {
    await page.getByRole("option", { name: "Heading with no link" }).click()
  } else if (link.startsWith("/")) {
    await page.getByRole("option", { name: "Web address" }).click()
    await drawer.getByLabel("Web address").fill(link)
  } else {
    await page.getByRole("option", { name: "Page", exact: true }).click()
    await drawer.getByRole("button", { name: /^Page: / }).click()
    await page
      .getByRole("dialog", { name: "Page", exact: true })
      .getByRole("button", { name: link, exact: true })
      .click()
  }
  if (label !== "") {
    await drawer.getByLabel("Label").fill(label)
  }
  await drawer.getByRole("button", { name: "Save", exact: true }).click()
  await expect(drawer).toBeHidden()
  for (let level = 0; level < levels; level++) {
    await page.keyboard.press("Alt+ArrowRight")
  }
}

async function publish(page: Page, name: string) {
  await expect(form(page).getByRole("status").first()).toHaveText("Saved")
  await button(page, "Publish").click()
  await publishSummary(page)
  await expect(liveMessage(page, name).first()).toBeVisible()
}

async function create(page: Page, name: string) {
  const drawer = page.getByRole("dialog", { name: "Create menu" })
  await drawer.getByLabel("Name").fill(name)
  await drawer.getByRole("button", { name: "Create", exact: true }).click()
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible()
}

test("a menu with three levels is translated and published, follows a page, and a channel gets its own", async ({
  page,
  context,
  post,
  makeChannel,
  setLanguages,
}) => {
  await setLanguages(DE)
  await makeChannel("Pop-up shop")
  const { entry: about } = await post(ENTRIES, {
    type: "page",
    title: "About us",
    slug: "about",
  })
  const publishAt = async (slug: string, revision: number) => {
    await post(`${ENTRIES}/${about.id}`, {
      revision,
      title: "About us",
      slug,
      translations: {
        [DE]: { title: { value: "Über uns" }, slug: "ueber-uns" },
      },
    })
    await post(`${ENTRIES}/${about.id}/publish`, { revision: revision + 1 })
  }
  await publishAt("about", 1)

  await openAdmin(page, PATH)
  await page.getByRole("button", { name: "Create menu" }).click()
  await create(page, "Main menu")
  await addItem(page, "Company", "", 0)
  await addItem(page, "", "About us", 1)
  await addItem(page, "Jobs", "/jobs", 2)
  await expect(form(page).locator("[aria-level='3']")).toContainText("Jobs")

  await form(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await button(page, "Edit Company").click()
  const german = page.getByRole("dialog", { name: "Edit item in German" })
  await german.getByRole("textbox", { name: "Label", exact: true }).fill("Firma")
  await german.getByRole("button", { name: "Done" }).click()
  await publish(page, "Main menu")

  const shop = await context.newPage()
  const expectMenu = async (heading: string, items: [string, string][]) => {
    const [, address] = items[0]
    await shop.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}${address}`)
    const menu = shop.getByRole("navigation").first()
    await expect(menu.locator("> ul > li > span")).toHaveText(heading)
    await expect(menu.getByRole("link")).toHaveText(items.map(([name]) => name))
    for (const [name, href] of items) {
      await expect(menu.getByRole("link", { name })).toHaveAttribute("href", href)
    }
    // Three levels, as in the admin.
    await expect(menu.locator("ul ul ul").getByRole("link")).toHaveText("Jobs")
  }
  await expectMenu("Company", [
    ["About us", "/about"],
    ["Jobs", "/jobs"],
  ])
  await expectMenu("Firma", [
    ["Über uns", "/de/ueber-uns"],
    ["Jobs", "/de/jobs"],
  ])

  // The page moves, and the menu needs no publish.
  await publishAt("our-story", 2)
  await expectMenu("Company", [
    ["About us", "/our-story"],
    ["Jobs", "/jobs"],
  ])

  // The storefront's channel gets its own, which begins as a copy.
  await page.getByRole("link", { name: "Menus", exact: true }).last().click()
  await page.getByRole("button", { name: "Create", exact: true }).click()
  const drawer = page.getByRole("dialog", { name: "Create menu" })
  await drawer.getByRole("combobox", { name: "Place" }).click()
  await page.getByRole("option", { name: "Header" }).click()
  await drawer.getByRole("combobox", { name: "Sales channel" }).click()
  await page.getByRole("option", { name: FIRST_CHANNEL }).click()
  await create(page, "Shop menu")
  await button(page, "Edit Company").click()
  const edited = page.getByRole("dialog", { name: "Edit item" })
  await edited.getByLabel("Label").fill("Shop")
  await edited.getByRole("button", { name: "Save", exact: true }).click()
  await expect(button(page, "Edit Shop")).toBeFocused()
  // Until the publish, nothing changes.
  await expectMenu("Company", [
    ["About us", "/our-story"],
    ["Jobs", "/jobs"],
  ])
  await publish(page, "Shop menu")
  await expectMenu("Shop", [
    ["About us", "/our-story"],
    ["Jobs", "/jobs"],
  ])
  await shop.close()
})
