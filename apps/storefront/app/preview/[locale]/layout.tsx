import type { ReactNode } from "react"
import { langOf } from "../../../lib/languages"
import { ORIGINAL } from "../../../lib/language-codes"
import "../../globals.css"

/** `../../../proxy.ts` puts the language there that the editor asks for. */
export default async function PreviewLayout({
  children,
  params,
}: LayoutProps<"/preview/[locale]"> & { children: ReactNode }) {
  const { locale } = await params
  return (
    <html lang={langOf(locale === ORIGINAL ? "" : locale)}>
      <body>{children}</body>
    </html>
  )
}
