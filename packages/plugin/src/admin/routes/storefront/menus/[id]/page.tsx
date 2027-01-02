import { useParams } from "react-router-dom"
import { MenuEditor } from "../../../../components/menu-editor"
import { StorefrontLayout } from "../../../../components/storefront-layout"
import { MenuTitle } from "../../../../components/menu-title"
import { READ_CONTENT } from "../../../../../constants"

const MenuPage = () => {
  const { id = "" } = useParams()
  return (
    <StorefrontLayout>
      <MenuEditor key={id} id={id} />
    </StorefrontLayout>
  )
}

export const handle = {
  breadcrumb: () => <MenuTitle />,
  // The window's title.
  label: "storefrontStudio.menus.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default MenuPage
