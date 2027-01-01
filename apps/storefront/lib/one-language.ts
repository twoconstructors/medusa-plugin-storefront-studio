/**
 * A record of Medusa and the plugin's content for it, both in one language, which
 * is `locale`: that of the address, unless the originals are written in it. `null`
 * when visitors cannot see the record.
 */
export async function inOneLanguage<
  Found,
  Content extends { locale: string | null },
>(
  /** Asks Medusa. */
  getRecord: (locale: string) => Promise<Found | null>,
  /** Asks the plugin, which has none for most records. */
  getContent: (record: Found, locale: string) => Promise<Content | null>,
  locale: string
): Promise<{ record: Found; entry: Content | null; locale: string } | null> {
  const record = await getRecord(locale)
  if (!record) {
    return null
  }
  const entry = await getContent(record, locale)
  if (!entry || (entry.locale ?? "") === locale) {
    return { record, entry, locale }
  }
  // The plugin answers in the original for the language that the originals are
  // written in, but Medusa can have a translation of the record for it.
  const itsLocale = entry.locale ?? ""
  const inItsLanguage = await getRecord(itsLocale)
  return inItsLanguage && { record: inItsLanguage, entry, locale: itsLocale }
}
