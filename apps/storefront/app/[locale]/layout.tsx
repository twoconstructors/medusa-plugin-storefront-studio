import type { Metadata } from "next"
import type { ReactNode } from "react"
import { getSettings } from "../../lib/content"
import { langOf, visitorLocale } from "../../lib/languages"
import "../globals.css"

export const metadata: Metadata = { title: "Test storefront" }

/** Around every page but the preview, which has a layout of its own. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await visitorLocale()
  const settings = await getSettings(locale)
  return (
    <html lang={langOf(locale, settings?.alternates[0]?.locale)}>
      <body>{children}</body>
    </html>
  )
}
