/**
 * The value of a date filter as it is in the address: a period up to now, such
 * as `7d`, which means the same in an old bookmark, or days from a calendar, as
 * `2026-12-01..2026-12-18`, where one of the two can be missing. A day starts
 * and ends in the time zone of the browser.
 */
export const datePresets = [
  { value: "today", daysAgo: 0, label: "storefrontStudio.list.date.today" },
  { value: "7d", daysAgo: 7, label: "storefrontStudio.list.date.last7Days" },
  { value: "30d", daysAgo: 30, label: "storefrontStudio.list.date.last30Days" },
  { value: "90d", daysAgo: 90, label: "storefrontStudio.list.date.last90Days" },
  {
    value: "365d",
    daysAgo: 365,
    label: "storefrontStudio.list.date.last12Months",
  },
]

export type DayRange = { from?: string; to?: string }

const RANGE = /^(\d{4}-\d\d-\d\d)?\.\.(\d{4}-\d\d-\d\d)?$/

/** Gives nothing for a preset, and for a value that is no range of days. */
export function readDayRange(value: string): DayRange | undefined {
  const [, from, to] = RANGE.exec(value) ?? []
  const days = [from, to].filter((day) => day !== undefined)
  return days.length > 0 && days.every(isDay) ? { from, to } : undefined
}

/**
 * Not before the year 1000, which is a year that is still being typed, and not
 * in 9999, because the API refuses the day after its last one.
 */
const isDay = (day: string): boolean =>
  day >= "1000" &&
  day < "9999" &&
  // A day such as 30 February is read as another one, or not at all.
  toDay(toDate(day)) === day

export const writeDayRange = ({ from = "", to = "" }: DayRange): string =>
  from || to ? `${from}..${to}` : ""

export const isDateFilter = (value: string): boolean =>
  datePresets.some((preset) => preset.value === value) ||
  readDayRange(value) !== undefined

/** The filter in the form that the admin API takes. */
export function toDateQuery(value: string): { $gte?: string; $lt?: string } {
  const preset = datePresets.find((preset) => preset.value === value)
  if (preset) {
    return { $gte: startOfDay(new Date(), -preset.daysAgo) }
  }
  const { from, to } = readDayRange(value) ?? {}
  return {
    $gte: from && startOfDay(toDate(from)),
    // The last day belongs to the range.
    $lt: to && startOfDay(toDate(to), 1),
  }
}

const startOfDay = (date: Date, daysLater = 0): string => {
  const start = new Date(date)
  start.setDate(start.getDate() + daysLater)
  start.setHours(0, 0, 0, 0)
  return start.toISOString()
}

export const toDate = (day: string): Date => new Date(`${day}T00:00:00`)

export const toDay = (date: Date): string =>
  [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
