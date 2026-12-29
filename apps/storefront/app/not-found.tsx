import { connection } from "next/server"
import { SiteFrame } from "../components/site-frame"

/** In the original: Next.js does not tell it the address, and so no language. */
export default async function NotFound() {
  // Asks Medusa for each request, and not once when the storefront is built.
  await connection()
  return (
    <SiteFrame locale={null}>
      <main>
        <h1>404</h1>
        <p>This page could not be found.</p>
      </main>
    </SiteFrame>
  )
}
