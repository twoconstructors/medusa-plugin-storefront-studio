import { useTranslation } from "react-i18next"
import { misfitOfKind } from "../draft/misfits"

const TIME = { hour: "2-digit", minute: "2-digit" } as const
const DAY = { day: "numeric", month: "short", ...TIME } as const

export const isToday = (date: Date) =>
  date.toDateString() === new Date().toDateString()

const isYesterday = (date: Date) => {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  return date.toDateString() === yesterday.toDateString()
}

const isThisYear = (date: Date) =>
  date.getFullYear() === new Date().getFullYear()

/** "Today, 14:20", "18 Dec, 09:12", or "18 Dec 2025, 09:12" in another year. */
export const useEditedAt = () => {
  const { t } = useTranslation()
  const format = useDateFormat()

  return (date: Date): string => {
    if (isToday(date)) {
      return t("storefrontStudio.date.today", { time: format(date, TIME) })
    }
    return format(date, isThisYear(date) ? DAY : { ...DAY, year: "numeric" })
  }
}

/** The same for what arrives, with "Yesterday, 17:36" for the day before. */
export const useReceivedAt = () => {
  const { t } = useTranslation()
  const format = useDateFormat()
  const editedAt = useEditedAt()
  return (date: Date): string =>
    isYesterday(date)
      ? t("storefrontStudio.date.yesterday", { time: format(date, TIME) })
      : editedAt(date)
}

/** "22 December 2026, 12:04", for the one place that has all of it. */
export const useWholeDate = () => {
  const { t } = useTranslation()
  const format = useDateFormat()
  return (date: Date): string =>
    t("storefrontStudio.date.dayAndTime", {
      day: format(date, { dateStyle: "long" }),
      time: format(date, TIME),
    })
}

/**
 * "Changes since 18 December", with the year when it is another one. On the day
 * itself, the time.
 */
export const useSince = () => {
  const { t } = useTranslation()
  const format = useDateFormat()
  const dayOf = useLongDay()

  return (date: Date): string =>
    isToday(date)
      ? t("storefrontStudio.date.changesSinceToday", {
          time: format(date, TIME),
        })
      : t("storefrontStudio.date.changesSince", { day: dayOf(date) })
}

/** "Checked today, 14:20", or "Checked 31 December, 14:20". */
export const useCheckedAt = () => {
  const { t } = useTranslation()
  const format = useDateFormat()
  const dayOf = useLongDay()

  return (date: Date): string => {
    const time = format(date, TIME)
    return isToday(date)
      ? t("storefrontStudio.date.checkedToday", { time })
      : t("storefrontStudio.date.checked", { day: dayOf(date), time })
  }
}

/** When a version was published, or the draft beside it was edited. */
export const useVersionDate = () => {
  const { t } = useTranslation()
  const format = useDateFormat()
  const dayOf = useLongDay()
  /** `Intl` would write "18 December at 09:12". */
  const moment = (date: Date, today: string): string => {
    const time = format(date, TIME)
    return isToday(date)
      ? t(`storefrontStudio.date.${today}`, { time })
      : t("storefrontStudio.date.dayAndTime", { day: dayOf(date), time })
  }

  return {
    /** "18 December, 09:12", or "Today, 14:20". */
    onItsOwn: (date: Date) => moment(date, "today"),
    /** "18 December, 09:12", or "today 14:20". */
    inLine: (date: Date) => moment(date, "todayInLine"),
    /** "18 December", or "today 14:20", because a day can have several. */
    dayInLine: (date: Date) =>
      isToday(date) ? moment(date, "todayInLine") : dayOf(date),
  }
}

/** When something happens by itself, in a sentence. */
export const useScheduledAt = () => {
  const { t } = useTranslation()
  const format = useDateFormat()
  const dayOf = useLongDay()
  const moment = (date: Date, day: string): string => {
    const time = format(date, TIME)
    return isToday(date)
      ? t("storefrontStudio.date.todayAt", { time })
      : t("storefrontStudio.date.dayAt", { day, time })
  }
  return {
    /** "Monday, 18 January at 09:00", or "today at 09:00". */
    withWeekday: (date: Date) =>
      moment(
        date,
        t("storefrontStudio.date.weekday", {
          weekday: format(date, { weekday: "long" }),
          day: dayOf(date),
        })
      ),
    /** "31 January at 23:59", or "today at 23:59". */
    inLine: (date: Date) => moment(date, dayOf(date)),
  }
}

/** "Riga (GMT+2)", or only "UTC" where there is no city, as it is at that time. */
export const useTimeZone = () => {
  const { i18n } = useTranslation()
  return (date: Date): string => {
    const { timeZone } = new Intl.DateTimeFormat().resolvedOptions()
    const offset =
      new Intl.DateTimeFormat(toLocale(i18n.language), {
        timeZoneName: "shortOffset",
      })
        .formatToParts(date)
        .find(({ type }) => type === "timeZoneName")?.value ?? ""
    const city = timeZone.includes("/")
      ? timeZone.slice(timeZone.lastIndexOf("/") + 1).replace(/_/g, " ")
      : undefined
    return city === undefined ? timeZone : `${city} (${offset})`
  }
}

/** "18 December", with the year when it is another one. */
const useLongDay = () => {
  const format = useDateFormat()
  return (date: Date) =>
    format(date, {
      day: "numeric",
      month: "long",
      ...(!isThisYear(date) && { year: "numeric" }),
    })
}

/** "31 January 2027" for the value of a date field, or what it has instead. */
export const useDayText = () => {
  const format = useDateFormat()
  return (value: string): string =>
    value === "" || misfitOfKind("date", value)
      ? value
      : format(new Date(`${value}T00:00:00Z`), {
          dateStyle: "long",
          timeZone: "UTC",
        })
}

/** "31 Jan 2027" for the same, where there is less room. */
export const useShortDay = () => {
  const format = useDateFormat()
  return (value: string): string =>
    value === "" || misfitOfKind("date", value)
      ? value
      : format(new Date(`${value}T00:00:00Z`), {
          dateStyle: "medium",
          timeZone: "UTC",
        })
}

/** "Heading, text and button label", as the language of the admin writes it. */
export const useWordList = () => {
  const { i18n } = useTranslation()
  return (words: string[]): string =>
    new Intl.ListFormat(toLocale(i18n.language)).format(words)
}

const useDateFormat = () => {
  const { i18n } = useTranslation()
  return (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(toLocale(i18n.language), options).format(date)
}

/**
 * Medusa writes some languages as `ptBR`, which `Intl` refuses. Its English has
 * no country; ours has the day before the month and 24 hours.
 */
export const toLocale = (language: string) =>
  language === "en"
    ? "en-GB"
    : language.replace(/^([a-z]{2})([A-Z]{2})$/, "$1-$2")
