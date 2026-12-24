import { Outlet } from "react-router-dom"
import { PageList } from "../../../components/page-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"

const PagesPage = () => (
  <StorefrontLayout>
    <PageList />
    {/* The editor of a page, over the list. */}
    <Outlet />
  </StorefrontLayout>
)

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.pages.title" />,
  // The window's title.
  label: "storefrontStudio.pages.title",
  translationNs: "translation",
}

export default PagesPage
