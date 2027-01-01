import { useTranslation } from "react-i18next"
import { Outlet } from "react-router-dom"
import { EntryList } from "../../../components/entry-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"

const PagesPage = () => {
  const { t } = useTranslation()
  return (
    <StorefrontLayout>
      <EntryList type="page" title={t("storefrontStudio.pages.title")} />
      {/* The editor of a page, over the list. */}
      <Outlet />
    </StorefrontLayout>
  )
}

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.pages.title" />,
  // The window's title.
  label: "storefrontStudio.pages.title",
  translationNs: "translation",
}

export default PagesPage
