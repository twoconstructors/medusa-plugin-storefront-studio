import { useTranslation } from "react-i18next"
import { Outlet } from "react-router-dom"
import { EntryList } from "../../../components/entry-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"

const CategoriesPage = () => {
  const { t } = useTranslation()
  return (
    <StorefrontLayout>
      <EntryList
        type="post_category"
        title={t("storefrontStudio.categories.title")}
        subtitle={t("storefrontStudio.categories.subtitle")}
      />
      {/* The editor of a category, over the list. */}
      <Outlet />
    </StorefrontLayout>
  )
}

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.categories.title" />,
  // The window's title.
  label: "storefrontStudio.categories.title",
  translationNs: "translation",
}

export default CategoriesPage
