import { MenuList } from "../../../components/menu-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"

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
}

export default MenusPage
