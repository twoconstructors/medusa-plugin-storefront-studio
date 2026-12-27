import { useTranslation } from "react-i18next"

const TIME = { hour: "2-digit", minute: "2-digit" } as const
const DAY = { day: "numeric", month: "short", ...TIME } as const

const isToday = (date: Date) =>
  date.toDateString() === new Date().toDateString()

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

/**
 * "Changes since 18 December", with the year when it is another one. On the day
 * itself, the time.
 */
export const useSince = () => {
  const { t } = useTranslation()
  const format = useDateFormat()

  return (date: Date): string =>
    isToday(date)
      ? t("storefrontStudio.date.changesSinceToday", {
          time: format(date, TIME),
        })
      : t("storefrontStudio.date.changesSince", {
          day: format(date, {
            day: "numeric",
            month: "long",
            ...(!isThisYear(date) && { year: "numeric" }),
          }),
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
