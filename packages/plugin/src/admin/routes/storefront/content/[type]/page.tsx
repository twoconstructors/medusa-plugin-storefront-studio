import { Outlet, useParams } from "react-router-dom"
import {
  ContentTypeList,
  ContentTypeTitle,
} from "../../../../components/content-type-list"
import { StorefrontLayout } from "../../../../components/storefront-layout"

const ContentTypePage = () => {
  const { type = "" } = useParams()
  return (
    <StorefrontLayout>
      <ContentTypeList key={type} type={type}>
        {/* The editor of an entry, over the list. */}
        <Outlet />
      </ContentTypeList>
    </StorefrontLayout>
  )
}

export const handle = {
  breadcrumb: () => <ContentTypeTitle />,
  // The window's title, which cannot have the name of the type.
  label: "storefrontStudio.menu.content",
  translationNs: "translation",
}

export default ContentTypePage
