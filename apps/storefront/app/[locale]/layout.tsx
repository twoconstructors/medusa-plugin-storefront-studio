import type { Metadata } from "next"
import type { ReactNode } from "react"
import { langOf, visitorLocale } from "../../lib/languages"
import "../globals.css"

export const metadata: Metadata = { title: "Test storefront" }

/** Around every page but the preview, which has a layout of its own. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={langOf(await visitorLocale())}>
      <body>{children}</body>
    </html>
  )
}
