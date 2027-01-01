/**
 * A day as visitors write it. It has no time and no time zone, so it is read and
 * written in the same one, or it would be the day before for some.
 */
export const dayText = (day: string, locale: string): string =>
  new Intl.DateTimeFormat(locale || "en", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`))
