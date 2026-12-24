/** What the tests of the editor share. */
import type { Page } from "@playwright/test"
import { expect } from "./test"

export const PATH = "/storefront/pages"
export const ENTRIES = "/admin/content/entries"
export const OWN_ADDRESS = /\/app\/storefront\/pages\/sfentry_\w+$/

export const editor = (page: Page) => page.getByRole("dialog")
export const field = (page: Page, name: string) =>
  editor(page).getByRole("textbox", { name, exact: true })
export const progress = (page: Page) => editor(page).getByRole("status")
export const tab = (page: Page, name: string) =>
  editor(page).getByRole("tab", { name })
export const close = (page: Page) =>
  editor(page).getByRole("button", { name: "Close" }).click()
export const prompt = (page: Page) => page.getByRole("alertdialog")

/** The changes that the browser sends, by their path. */
export function watchChanges(page: Page): string[] {
  const sent: string[] = []
  page.on("request", (request) => {
    const { pathname } = new URL(request.url())
    if (request.method() !== "GET" && pathname.startsWith(ENTRIES)) {
      sent.push(pathname)
    }
  })
  return sent
}

/** Holds each change back until it is let through, one by one. */
export async function holdChanges(page: Page) {
  const waiting: (() => void)[] = []
  let count = 0
  await page.route(`**${ENTRIES}**`, async (route) => {
    if (route.request().method() === "POST") {
      count++
      await new Promise<void>((resolve) => waiting.push(resolve))
    }
    await route.continue()
  })
  return {
    /** How many were sent so far. */
    count: () => count,
    letOneThrough: async () => {
      await expect.poll(() => waiting.length).toBeGreaterThan(0)
      waiting.shift()!()
    },
  }
}
