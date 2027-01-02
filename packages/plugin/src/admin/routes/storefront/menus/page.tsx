import { MenuList } from "../../../components/menu-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"
import { READ_CONTENT } from "../../../../constants"

const MenusPage = () => (
  <StorefrontLayout>
    <MenuList />
  </StorefrontLayout>
)

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.menus.title" />,
  // The window's title.
  label: "storefrontStudio.menus.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default MenusPage
