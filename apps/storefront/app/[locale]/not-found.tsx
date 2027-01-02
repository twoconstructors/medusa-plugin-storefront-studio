import { SiteFrame } from "../../components/site-frame"
import { visitorLocale } from "../../lib/languages"

export default async function NotFound() {
  return (
    <SiteFrame locale={await visitorLocale()}>
      <main>
        <h1>404</h1>
        <p>This page could not be found.</p>
      </main>
    </SiteFrame>
  )
}
