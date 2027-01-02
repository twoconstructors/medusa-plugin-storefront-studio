import { useTranslation } from "react-i18next"
import { Outlet } from "react-router-dom"
import { EntryList } from "../../../components/entry-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"
import { READ_CONTENT } from "../../../../constants"

const PostsPage = () => {
  const { t } = useTranslation()
  return (
    <StorefrontLayout>
      <EntryList type="post" title={t("storefrontStudio.posts.title")} />
      {/* The editor of a post, over the list. */}
      <Outlet />
    </StorefrontLayout>
  )
}

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.posts.title" />,
  // The window's title.
  label: "storefrontStudio.posts.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default PostsPage
