/** Addresses with slashes, and those that a page had before. */
import type { Page } from "@playwright/test"
import {
  editor,
  ENTRIES,
  expectLive,
  field,
  PATH,
  progress,
  publishPage,
  tab,
} from "./editor"
import { expect, openAdmin, setLocales, test as base } from "./test"

const DE = "de-DE"

const test = base.extend<{
  /** Creates a page that is live, and gives back its id. */
  create: (draft: object) => Promise<string>
}>({
  create: async ({ post }, use) => {
    await use(async (draft) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "About",
        slug: "about",
        ...draft,
      })
      await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
      return entry.id
    })
  },
})

const HIDDEN = /^Visitors may not find this page. Your storefront has something else/
const LEADS = /^They still work: visitors who open one are sent to the address above/

const oldAddresses = (page: Page) =>
  editor(page)
    .getByRole("list", { name: "Old addresses" })
    .getByRole("listitem")

test("an address with slashes is published, and a warning does not stop it", async ({
  page,
  get,
  create,
}) => {
  const id = await create({})
  await openAdmin(page, `${PATH}/${id}`)
  await tab(page, "Settings").click()
  const address = field(page, "Address")
  await expect(editor(page).getByText("Old addresses")).toHaveCount(0)

  await address.fill("/about/")
  await expect(address).toHaveAttribute("aria-invalid", "true")

  await address.fill("/products/care")
  await expect(address).toHaveAccessibleDescription(HIDDEN)
  await publishPage(page)
  await expectLive(page, "About")
  // The publish says which addresses are old now.
  await expect(oldAddresses(page)).toHaveText(["/about"])
  await expect(editor(page).getByText(LEADS)).toBeVisible()

  await address.fill("/about/team")
  await expect(address).toHaveAccessibleDescription(
    "Use slashes to group pages, such as /about/team"
  )
  await expect(progress(page)).toHaveText("Saved")
  await publishPage(page)
  await expect(oldAddresses(page)).toHaveText(["/products/care", "/about"])
  expect((await get(`${ENTRIES}/${id}`)).entry.live.slug).toBe("about/team")
})

test("old addresses say their language, and that they lead nowhere offline", async ({
  page,
  get,
  post,
  create,
}) => {
  await setLocales(get, post, DE)
  try {
    const id = await create({ translations: { [DE]: { slug: "wir" } } })
    await post(`${ENTRIES}/${id}`, {
      revision: 1,
      title: "About",
      slug: "about-us",
      translations: { [DE]: { slug: "firma" } },
    })
    await post(`${ENTRIES}/${id}/publish`, { revision: 2 })
    await openAdmin(page, `${PATH}/${id}`)
    await tab(page, "Settings").click()
    await expect(oldAddresses(page)).toHaveText(["/aboutEvery language"])
    await editor(page).getByRole("combobox", { name: "Language" }).click()
    await page.getByRole("option", { name: /^German/ }).click()
    await expect(oldAddresses(page)).toHaveText(["/wirGerman"])

    await post(`${ENTRIES}/${id}/unpublish`, {})
    await page.reload()
    await tab(page, "Settings").click()
    await expect(
      editor(page).getByText(
        "They lead to the address above once this is published again."
      )
    ).toBeVisible()

    // Without the language, its old address leads nowhere.
    await setLocales(get, post)
    await page.reload()
    await tab(page, "Settings").click()
    await expect(oldAddresses(page)).toHaveText(["/about-us", "/about"])
    await page.route(`**${ENTRIES}/${id}`, async (route) => {
      const { entry } = await (await route.fetch()).json()
      await route.fulfill({ json: { entry: { ...entry, old_addresses: null } } })
    })
    await page.reload()
    await tab(page, "Settings").click()
    await expect(
      editor(page).getByText("The old addresses could not be loaded.")
    ).toBeVisible()
  } finally {
    await setLocales(get, post)
  }
})
