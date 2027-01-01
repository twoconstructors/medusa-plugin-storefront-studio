import { ENTRIES, PATH, prompt } from "./editor"
import {
  fillTime,
  inDays,
  refuse,
  shortTime,
  weekdayTime,
  ZONE,
} from "./schedules"
import { expect, openAdmin, PHONE, test, titles } from "./test"

test.use({ timezoneId: ZONE })

const START = inDays(17)
const END = inDays(5, 23)

test("the list says what happens when, and finds it by its status", async ({
  page,
  post,
  sql,
}) => {
  const make = async (title: string) =>
    (await post(ENTRIES, { type: "page", title, slug: title.toLowerCase() }))
      .entry.id
  const publish = (id: string, more = {}) =>
    post(`${ENTRIES}/${id}/publish`, { revision: 1, ...more })
  const schedule = (id: string, revision = 1) =>
    post(`${ENTRIES}/${id}/schedule`, { revision, starts_at: START })
  await make("Draft")
  await schedule(await make("New"))
  const live = await make("Live")
  await publish(live)
  await post(`${ENTRIES}/${live}`, { revision: 1, title: "Live", slug: "live2" })
  await schedule(live, 2)
  await publish(await make("Ending"), { ends_at: END })
  const failed = await make("Failed")
  await schedule(failed)
  await refuse(sql, failed, { path: "slug", code: "slug_in_use", message: "" })

  await openAdmin(page, PATH)
  const row = (title: string) =>
    page.getByRole("row").filter({
      has: page.getByRole("link", { name: title, exact: true }),
    })
  await expect(row("New")).toContainText(
    `ScheduledGoes live ${shortTime(START)}`
  )
  await expect(row("Live")).toContainText(
    `ScheduledLive, changes ${shortTime(START)}`
  )
  await expect(row("Ending")).toContainText(
    `PublishedGoes offline ${shortTime(END)}`
  )
  await expect(row("Failed")).toContainText("Schedule failedToday, ")

  await page.goto(`/app${PATH}?status=scheduled&order=title`)
  await expect(titles(page)).toHaveText(["Live", "New"])
  await page.goto(`/app${PATH}?status=schedule_failed`)
  await expect(titles(page)).toHaveText(["Failed"])

  await page.setViewportSize(PHONE)
  await page.goto(`/app${PATH}`)
  await expect(
    row("New").locator(".sfs-narrow").getByText(`Goes live ${shortTime(START)}`)
  ).toBeVisible()
})

test("a page goes offline at a chosen time", async ({ page, post, get }) => {
  const { entry } = await post(ENTRIES, {
    type: "page",
    title: "Sale",
    slug: "sale",
  })
  await post(`${ENTRIES}/${entry.id}/publish`, { revision: 1 })
  await post(`${ENTRIES}/${entry.id}/schedule`, { revision: 1, starts_at: START })
  await openAdmin(page, PATH)
  await page.getByRole("button", { name: "Actions for Sale" }).click()
  await page.getByRole("menuitem", { name: "Unpublish" }).click()
  await expect(prompt(page)).toContainText(
    `It is scheduled to go live again: ${weekdayTime(START)}.`
  )
  await prompt(page).getByRole("radio", { name: /^At a chosen time/ }).click()
  const schedule = prompt(page).getByRole("button", { name: "Schedule" })
  await expect(schedule).toBeDisabled()
  await fillTime(prompt(page), "Goes offline", inDays(-1))
  await expect(prompt(page)).toContainText("Choose a time that is still to come.")
  await expect(schedule).toBeDisabled()
  await fillTime(prompt(page), "Goes offline", END)
  await schedule.click()
  await expect(prompt(page)).toHaveCount(0)
  await expect(
    page.locator("[data-sonner-toast]", {
      hasText: `Goes offline ${weekdayTime(END)}`,
    })
  ).toBeVisible()
  expect((await get(`${ENTRIES}/${entry.id}`)).entry).toMatchObject({
    status: "published",
    ends_at: END.toISOString(),
    scheduled: { ends_at: null },
  })

  // After what is scheduled has gone live, it is that which ends.
  const late = inDays(25)
  await page.getByRole("button", { name: "Actions for Sale" }).click()
  await page.getByRole("menuitem", { name: "Unpublish" }).click()
  await prompt(page).getByRole("radio", { name: /^At a chosen time/ }).click()
  await fillTime(prompt(page), "Goes offline", late)
  await schedule.click()
  await expect(prompt(page)).toHaveCount(0)
  expect((await get(`${ENTRIES}/${entry.id}`)).entry).toMatchObject({
    ends_at: late.toISOString(),
    scheduled: {
      starts_at: START.toISOString(),
      ends_at: late.toISOString(),
    },
  })
})
