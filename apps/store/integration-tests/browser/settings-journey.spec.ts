/** The site settings, from an empty form to the pages of the storefront. */
import { mergeTests } from "@playwright/test"
import { test as describedTest } from "./descriptions"
import { prompt, publishSummary } from "./editor"
import {
  addButton,
  addDrawer,
  button,
  choice,
  chooseChannel,
  createButton,
  expectLive,
  field,
  FIRST_CHANNEL,
  form,
  group,
  OWN_SET,
  PATH,
  progress,
  setMenu,
  test as settingsTest,
} from "./settings"
import { expect, openAdmin, setLocales } from "./test"

const DE = "de-DE"

const test = mergeTests(settingsTest, describedTest)

test.beforeEach(({ get, post }) => setLocales(get, post, DE))
test.afterEach(({ get, post }) => setLocales(get, post))

test("settings are translated and published, and a sales channel gets its own for a while", async ({
  page,
  context,
  makeChannel,
  makeShirt,
}) => {
  // With one sales channel alone, there would be nothing to choose.
  await makeChannel("Pop-up shop")
  // The example storefront shows its products in every language.
  await makeShirt()
  const shop = await context.newPage()
  const expectShop = async (
    texts: { name: string; news?: string; email?: string },
    query = ""
  ) => {
    await shop.goto(
      `${process.env.BROWSER_TEST_STOREFRONT_URL}/products/linen-shirt${query}`
    )
    await expect(shop.getByRole("banner")).toHaveText(texts.name)
    const news = shop.locator(".announcement")
    const footer = shop.getByRole("contentinfo")
    await (texts.news
      ? expect(news).toHaveText(texts.news)
      : expect(news).toHaveCount(0))
    await (texts.email
      ? expect(footer).toHaveText(texts.email)
      : expect(footer).toHaveCount(0))
  }

  // The settings of every sales channel, in both languages.
  await openAdmin(page, PATH)
  await field(page, "Site name").fill("Baltic Linen")
  await field(page, "Email").fill("hello@example.com")
  await field(page, "Text").fill("Free shipping")
  await form(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await group(page, "Shop")
    .getByRole("textbox", { name: /^Site name/ })
    .fill("Baltisches Leinen")
  await group(page, "Announcement")
    .getByRole("textbox", { name: /^Text/ })
    .fill("Kostenloser Versand")
  await expect(progress(page)).toHaveText("Saved")
  await button(page, "Publish").click()
  await publishSummary(page)
  await expectLive(page)
  const original = {
    name: "Baltic Linen",
    news: "Free shipping",
    email: "hello@example.com",
  }
  await expectShop(original)
  await expectShop(
    { ...original, name: "Baltisches Leinen", news: "Kostenloser Versand" },
    `?locale=${DE}`
  )

  // The storefront's sales channel gets its own, which begins as a copy.
  await addButton(page).click()
  await chooseChannel(page, FIRST_CHANNEL)
  await createButton(page).click()
  await expect(addDrawer(page)).toBeHidden()
  await expect(page).toHaveURL(OWN_SET)
  await expect(field(page, "Email")).toHaveValue("hello@example.com")
  await field(page, "Site name").fill("Linen outlet")
  await field(page, "Text").fill("")
  await expect(progress(page)).toHaveText("Saved")
  // Until the publish, nothing changes.
  await expectShop(original)
  await button(page, "Publish").click()
  await publishSummary(page)
  await expectLive(page, `The settings for ${FIRST_CHANNEL} are live`)
  // What is empty there stays empty.
  await expectShop({ name: "Linen outlet", email: "hello@example.com" })

  await setMenu(page).click()
  await page.getByRole("menuitem", { name: "Delete these settings" }).click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(choice(page)).toHaveText("Default settings")
  await expect(field(page, "Site name")).toHaveValue("Baltic Linen")
  await expectShop(original)
  await shop.close()
})
