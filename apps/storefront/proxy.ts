import { NextResponse } from "next/server"
import { adminUrl } from "./lib/settings"

export const config = { matcher: "/preview" }

/**
 * The headers of the preview page. Next.js itself answers a page that it renders
 * for each request with `no-store`.
 */
export function proxy() {
  return NextResponse.next({
    headers: {
      // Only Medusa's admin can show it in a frame.
      "content-security-policy": `frame-ancestors ${new URL(adminUrl()).origin}`,
      // The address has the token.
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
    },
  })
}
