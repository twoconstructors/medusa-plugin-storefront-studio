/** The card below the site settings, with the version of the plugin. */
import { version } from "medusa-plugin-storefront-studio/package.json"
import type { Page } from "@playwright/test"
import { PATH, test } from "./settings"
import { expect, openAdmin, PHONE } from "./test"

const VERSION = "**/admin/content/version"
const CHANGELOG =
  "https://github.com/twoconstructors/medusa-plugin-storefront-studio/blob/main/CHANGELOG.md"

const card = (page: Page) =>
  page.getByRole("region", { name: "Storefront Studio", exact: true })

/** What the server says when npm has answered. */
const answer = (page: Page, newer_version: string | null, checked_at: Date) =>
  page.route(VERSION, (route) =>
    route.fulfill({ json: { version: "0.3.0", newer_version, checked_at } })
  )

test("without an answer from npm, only the installed version is there", async ({
  page,
}) => {
  await openAdmin(page, PATH)

  await expect(card(page)).toContainText(`Version ${version}`)
  await expect(card(page)).not.toContainText("Up to date")
  await expect(card(page)).not.toContainText("Checked")
  await expect(card(page)).not.toContainText("available")
  await expect(card(page).getByRole("link")).toHaveText("Changelog")
})

test("the newest version is up to date, and a newer one is named", async ({
  page,
  makeChannel,
  makeOwn,
}) => {
  const id = await makeOwn(await makeChannel("Outlet"), { site_name: "Outlet" })
  const now = new Date()
  const time = now.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  })
  await answer(page, null, now)
  await openAdmin(page, PATH)
  await expect(card(page)).toContainText("Version 0.3.0")
  await expect(card(page).getByText("Up to date", { exact: true })).toBeVisible()
  await expect(card(page)).toContainText(`Checked today, ${time}`)
  const link = card(page).getByRole("link")
  await expect(link).toHaveText("Changelog")
  await expect(link).toHaveAttribute("href", CHANGELOG)
  await expect(link).toHaveAttribute("target", "_blank")

  await answer(page, "0.4.0", now)
  await page.setViewportSize(PHONE)
  // The settings of one channel have it too.
  await page.goto(`/app${PATH}/${id}`)
  await expect(
    card(page).getByText("0.4.0 is available", { exact: true })
  ).toBeVisible()
  await expect(card(page)).toContainText("Version 0.3.0")
  await expect(card(page)).toContainText(
    "Your developer can install the newer version."
  )
  await expect(card(page)).not.toContainText("Checked")
  await expect(link).toHaveText("What’s new")
  await expect(link).toHaveAttribute("href", CHANGELOG)
  // A finger needs 44 px.
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
  ).toBeLessThanOrEqual(0)
})

test("when the version cannot be loaded, the settings are there without it", async ({
  page,
}) => {
  await page.route(VERSION, (route) => route.fulfill({ status: 500, json: {} }))
  const refused = page.waitForResponse(VERSION)
  await openAdmin(page, PATH)
  await refused

  await expect(page.getByRole("textbox", { name: "Site name" })).toBeVisible()
  await expect(card(page)).toHaveCount(0)
})
