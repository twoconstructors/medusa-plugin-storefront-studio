import type { Page } from "@playwright/test"
import {
  button,
  editor,
  ENTRIES,
  field,
  loseNextAnswer,
  PATH,
  progress,
  publishPage,
  summary,
  tab,
  tapHeight,
  watchChanges,
} from "./editor"
import {
  fillTime,
  inDays,
  longTime,
  note,
  refuse,
  weekdayTime,
  ZONE,
} from "./schedules"
import { expect, openAdmin, PHONE, test } from "./test"

test.use({ timezoneId: ZONE })

const START = inDays(17)
const END = inDays(30, 23)

type Post = (path: string, body: object) => Promise<any>

const makePage = async (post: Post, title = "Sale", slug = "sale") =>
  (await post(ENTRIES, { type: "page", title, slug })).entry.id as string
const schedule = (post: Post, id: string) =>
  post(`${ENTRIES}/${id}/schedule`, { revision: 1, starts_at: START })

const drawer = (page: Page) => page.getByRole("dialog", { name: "Change time" })
const later = (page: Page) =>
  summary(page).getByRole("radio", { name: /^At a chosen time/ })
const scheduleButton = (page: Page) =>
  summary(page).getByRole("button", { name: "Schedule", exact: true })
const mark = (page: Page, name: string) =>
  editor(page).locator(".sfs-status", { hasText: name })

test("a page is scheduled, changed since, scheduled again, moved and removed", async ({
  page,
  post,
  get,
}) => {
  const id = await makePage(post)
  const read = async () => (await get(`${ENTRIES}/${id}`)).entry
  await openAdmin(page, `${PATH}/${id}`)

  await button(page, "Publish").click()
  await expect(summary(page).getByRole("radio", { name: /^Now/ })).toBeChecked()
  await expect(
    summary(page).getByRole("group", { name: "Goes live" })
  ).toHaveCount(0)
  await later(page).click()
  await expect(scheduleButton(page)).toBeDisabled()
  await expect(scheduleButton(page)).toHaveAccessibleDescription(
    "Choose when it goes live."
  )

  await fillTime(summary(page), "Goes live", inDays(-3))
  await expect(scheduleButton(page)).toHaveAccessibleDescription(
    "Choose a time that is still to come."
  )
  await fillTime(summary(page), "Goes live", START)
  await fillTime(summary(page), "Goes offline", inDays(16))
  await expect(scheduleButton(page)).toHaveAccessibleDescription(
    "Choose a time after it goes live."
  )
  await fillTime(summary(page), "Goes offline", END)
  await expect(summary(page)).toContainText("In your time zone, Riga (GMT+")
  await expect(summary(page)).toContainText(
    `Goes live in all sales channels on ${weekdayTime(START)}, as it is now.`
  )
  await scheduleButton(page).click()

  const waiting = note(page, `Goes live ${weekdayTime(START)}`)
  await expect(waiting).toBeVisible()
  await expect(waiting).toContainText(`Goes offline ${longTime(END)}.`)
  await expect(button(page, "Include changes")).toHaveCount(0)
  await expect(button(page, "Publish")).toBeFocused()
  await expect(mark(page, "Scheduled")).toBeVisible()
  await expect(
    page.locator("[data-sonner-toast]", { hasText: weekdayTime(START) })
  ).toBeVisible()
  expect(await read()).toMatchObject({
    status: "draft",
    scheduled: {
      revision: 1,
      starts_at: START.toISOString(),
      ends_at: END.toISOString(),
    },
  })

  // What is typed now is not in it, until it is included.
  await field(page, "Title").fill("Big sale")
  await expect(waiting).toContainText(
    "You changed the page after scheduling it. Those changes are not included."
  )
  await button(page, "Include changes").click()
  await expect(later(page)).toBeChecked()
  await scheduleButton(page).click()
  await expect(waiting).not.toContainText("not included")
  expect((await read()).scheduled).toMatchObject({
    revision: 2,
    starts_at: START.toISOString(),
    ends_at: END.toISOString(),
  })

  // Only the time, and the end goes.
  const moved = inDays(20, 15)
  await button(page, "Change time").click()
  await fillTime(drawer(page), "Goes live", moved)
  await drawer(page).getByRole("button", { name: "Clear date" }).last().click()
  await drawer(page).getByRole("button", { name: "Save" }).click()
  await expect(note(page, `Goes live ${weekdayTime(moved)}`)).toBeVisible()
  await expect(button(page, "Change time")).toBeFocused()
  expect((await read()).scheduled).toMatchObject({
    revision: 2,
    starts_at: moved.toISOString(),
    ends_at: null,
  })

  // The history has it below the draft.
  await tab(page, "History").click()
  await expect(editor(page).locator(".sfs-version-scheduled")).toContainText(
    "Scheduled"
  )
  await expect(note(page, /^Goes live/)).toHaveCount(0)
  await tab(page, "Content").click()

  await button(page, "Change time").click()
  await drawer(page).getByRole("button", { name: "Remove" }).click()
  await expect(note(page, /^Goes live/)).toHaveCount(0)
  await expect(button(page, "Publish")).toBeFocused()
  await expect(field(page, "Title")).toHaveValue("Big sale")
  expect((await read()).scheduled).toBeNull()
})

test("a publish now takes the schedule away, and says so first", async ({
  page,
  post,
  get,
}) => {
  const id = await makePage(post)
  await schedule(post, id)
  await openAdmin(page, `${PATH}/${id}`)
  await expect(note(page, /^Goes live/)).toBeVisible()
  await button(page, "Publish").click()
  await expect(summary(page)).toContainText(
    `Publishing now takes the schedule for ${weekdayTime(START)} away.`
  )
  await summary(page).getByRole("button", { name: "Publish", exact: true }).click()
  await expect(mark(page, "Published")).toBeVisible()
  await expect(note(page, /^Goes live/)).toHaveCount(0)
  expect((await get(`${ENTRIES}/${id}`)).entry).toMatchObject({
    status: "published",
    scheduled: null,
  })
})

test("one that was refused says why, and can be scheduled again", async ({
  page,
  post,
  sql,
}) => {
  const id = await makePage(post, "Team", "team")
  await schedule(post, id)
  const other = await makePage(post, "Our people", "team")
  await post(`${ENTRIES}/${other}/publish`, { revision: 1 })
  await refuse(sql, id, {
    path: "slug",
    code: "slug_in_use",
    message: "It is in use.",
    used_by: { id: other, title: "Our people", sales_channel_ids: null },
  })

  await openAdmin(page, `${PATH}/${id}`)
  const refused = note(page, /^Not published today at/)
  await expect(refused).toContainText(
    "“Our people” already uses this address. Correct that, then publish or schedule again."
  )
  await expect(mark(page, "Schedule failed")).toBeVisible()
  await expect(field(page, "Address")).toHaveAccessibleDescription(
    /“Our people” already uses this address/
  )
  await expect(
    refused.getByRole("link", { name: "Open “Our people”" })
  ).toHaveAttribute("href", new RegExp(`/storefront/pages/${other}$`))

  await field(page, "Address").fill("/our-team")
  await button(page, "Schedule again").click()
  // The time that has passed has to be chosen again.
  await expect(scheduleButton(page)).toBeDisabled()
  await fillTime(summary(page), "Goes live", START)
  await scheduleButton(page).click()
  await expect(note(page, `Goes live ${weekdayTime(START)}`)).toBeVisible()
  await expect(mark(page, "Schedule failed")).toHaveCount(0)
})

test("a schedule whose answer is lost is looked up, and not sent again", async ({
  page,
  post,
}) => {
  const id = await makePage(post)
  await openAdmin(page, `${PATH}/${id}`)
  await expect(progress(page)).toHaveText("Saved")
  await loseNextAnswer(page)
  const sent = watchChanges(page)
  await button(page, "Publish").click()
  await later(page).click()
  await fillTime(summary(page), "Goes live", START)
  await scheduleButton(page).click()
  await expect(note(page, `Goes live ${weekdayTime(START)}`)).toBeVisible()
  expect(sent).toHaveLength(1)
})

test("an open page learns that its time has come", async ({
  page,
  post,
  sql,
}) => {
  // The store's job runs at the next minute, and the page asks after that.
  test.setTimeout(150_000)
  const id = await makePage(post)
  await schedule(post, id)
  await openAdmin(page, `${PATH}/${id}`)
  await expect(note(page, /^Goes live/)).toBeVisible()
  await sql(
    `update storefront_studio_entry_version set starts_at = now()
     where entry_id = $1 and status = 'scheduled'`,
    [id]
  )
  await page.reload()
  await field(page, "Title").fill("Sale now")
  await expect(mark(page, "Unpublished changes")).toBeVisible({
    timeout: 100_000,
  })
  await expect(note(page, /^Goes live/)).toHaveCount(0)
  await expect(field(page, "Title")).toHaveValue("Sale now")
  await tab(page, "History").click()
  await expect(editor(page).locator("ul.sfs-versions")).toContainText(
    "scheduled"
  )
})

test("site settings are scheduled, and never end", async ({
  page,
  post,
  get,
}) => {
  const { entry } = await post(ENTRIES, { type: "settings" })
  await post(`${ENTRIES}/${entry.id}`, {
    revision: entry.draft.revision,
    fields: { site_name: "Linen" },
  })
  await openAdmin(page, "/storefront/settings")
  await page.getByRole("button", { name: "Publish", exact: true }).click()
  await later(page).click()
  await expect(
    summary(page).getByRole("group", { name: "Goes offline" })
  ).toHaveCount(0)
  await fillTime(summary(page), "Goes live", START)
  await scheduleButton(page).click()
  const waiting = page.getByRole("region", {
    name: `Goes live ${weekdayTime(START)}`,
  })
  await expect(waiting).toBeVisible()
  await page.getByRole("textbox", { name: "Site name" }).fill("Baltic Linen")
  await expect(waiting).toContainText("You changed the settings")
  await waiting.getByRole("button", { name: "Change time" }).click()
  await expect(
    drawer(page).getByRole("group", { name: "Goes offline" })
  ).toHaveCount(0)
  await drawer(page).getByRole("button", { name: "Cancel" }).click()
  expect((await get(`${ENTRIES}/${entry.id}`)).entry.scheduled).toMatchObject({
    starts_at: START.toISOString(),
    ends_at: null,
  })
})

test("on a phone, the note and its drawer can be used with a finger", async ({
  page,
  post,
}) => {
  await page.setViewportSize(PHONE)
  const id = await makePage(post)
  await schedule(post, id)
  await openAdmin(page, `${PATH}/${id}`)
  await field(page, "Title").fill("Big sale")
  await expect(
    editor(page).getByText("Scheduled, with later changes")
  ).toBeVisible()
  for (const name of ["Change time", "Include changes"]) {
    expect(await tapHeight(button(page, name))).toBeGreaterThanOrEqual(44)
  }
  await button(page, "Change time").click()
  expect(
    await tapHeight(drawer(page).getByRole("button", { name: "Remove" }))
  ).toBeGreaterThanOrEqual(44)
  await drawer(page).getByRole("button", { name: "Cancel" }).click()
  await publishPage(page)
  await expect(note(page, /^Goes live/)).toHaveCount(0)
})
