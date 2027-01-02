/** The checkboxes of a list, and the bar for what is selected. */
import type { Page } from "@playwright/test"

export const bar = (page: Page) =>
  page.getByRole("dialog", { name: "Selected rows" })
export const selectPage = (page: Page) =>
  page.getByRole("checkbox", { name: "Select all on this page" })
export const selectRow = (page: Page, name: string) =>
  page.getByRole("checkbox", { name: `Select ${name}`, exact: true })
