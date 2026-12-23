import { useTranslation } from "react-i18next"

const TIME = { hour: "2-digit", minute: "2-digit" } as const
const DAY = { day: "numeric", month: "short", ...TIME } as const

/** "Today, 14:20", "18 Dec, 09:12", or "18 Dec 2025, 09:12" in another year. */
export const useEditedAt = () => {
  const { t, i18n } = useTranslation()
  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(toLocale(i18n.language), options).format(date)

  return (date: Date): string => {
    const now = new Date()
    if (date.toDateString() === now.toDateString()) {
      return t("storefrontStudio.date.today", { time: format(date, TIME) })
    }
    return date.getFullYear() === now.getFullYear()
      ? format(date, DAY)
      : format(date, { ...DAY, year: "numeric" })
  }
}

/**
 * Medusa writes some languages as `ptBR`, which `Intl` refuses. Its English has
 * no country; ours has the day before the month and 24 hours.
 */
export const toLocale = (language: string) =>
  language === "en"
    ? "en-GB"
    : language.replace(/^([a-z]{2})([A-Z]{2})$/, "$1-$2")
