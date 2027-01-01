import { Outlet } from "react-router-dom"
import { RedirectList } from "../../../components/redirect-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"

const RedirectsPage = () => (
  <StorefrontLayout>
    <RedirectList />
    {/* A redirect or the import, over the list. */}
    <Outlet />
  </StorefrontLayout>
)

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.redirects.title" />,
  // The window's title.
  label: "storefrontStudio.redirects.title",
  translationNs: "translation",
}

export default RedirectsPage
