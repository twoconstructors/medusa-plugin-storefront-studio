/** What the tests of scheduled publishing share. Their browser is in Riga. */
import type { Locator, Page } from "@playwright/test"
import { editor } from "./editor"

const DAY = 24 * 60 * 60 * 1000
export const ZONE = "Europe/Riga"

const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, ...options }).format(date)

const hourOf = (date: Date) =>
  Number(format(date, { hour: "2-digit", hourCycle: "h23" }))

/** At that hour in Riga, so many days from now. */
export function inDays(days: number, hour = 9): Date {
  const day = new Date(Date.now() + days * DAY).toISOString().slice(0, 10)
  // In summer, Riga is further from UTC.
  const noon = new Date(`${day}T12:00:00Z`)
  return new Date(noon.getTime() + (hour - hourOf(noon)) * 60 * 60 * 1000)
}

/** Left out in this year. */
const yearOf = (date: Date) => {
  const year = { year: "numeric" } as const
  return format(date, year) === format(new Date(), year) ? {} : year
}

/** "18 January at 09:00", as the editor writes it. */
export const longTime = (date: Date) =>
  `${format(date, { day: "numeric", month: "long", ...yearOf(date) })} at ${format(date, { hour: "2-digit", minute: "2-digit" })}`

/** "Monday, 18 January at 09:00". */
export const weekdayTime = (date: Date) =>
  `${format(date, { weekday: "long" })}, ${longTime(date)}`

/** "18 Jan, 09:00", as a list writes it. */
export const shortTime = (date: Date) =>
  format(date, {
    day: "numeric",
    month: "short",
    ...yearOf(date),
    hour: "2-digit",
    minute: "2-digit",
  })

/** Types a whole hour into Medusa's field, part by part, as its English has them. */
export async function fillTime(within: Locator, label: string, date: Date) {
  const field = within.getByRole("group", { name: label, exact: true })
  const hour = hourOf(date)
  const parts = {
    month: format(date, { month: "numeric" }),
    day: format(date, { day: "numeric" }),
    year: format(date, { year: "numeric" }),
    hour: String(hour % 12 || 12),
    minute: "00",
    "AM/PM": hour < 12 ? "A" : "P",
  }
  for (const [name, value] of Object.entries(parts)) {
    const part = field.getByRole("spinbutton", { name: new RegExp(`^${name}`) })
    await part.focus()
    await part.pressSequentially(value)
  }
}

/** The note above the form. */
export const note = (page: Page, name: string | RegExp) =>
  editor(page).getByRole("region", { name })

/** As the job leaves one that it could not make live. */
export const refuse = async (
  sql: (query: string, values?: unknown[]) => Promise<any[]>,
  entryId: string,
  error: object
) =>
  await sql(
    `update storefront_studio_entry_version
     set starts_at = now() - interval '1 second', refusal = $1
     where entry_id = $2 and status = 'scheduled'`,
    [
      JSON.stringify({
        refused_at: new Date().toISOString(),
        code: null,
        message: "It was refused.",
        errors: [error],
      }),
      entryId,
    ]
  )
