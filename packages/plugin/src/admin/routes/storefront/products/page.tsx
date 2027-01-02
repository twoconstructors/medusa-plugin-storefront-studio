import { Outlet } from "react-router-dom"
import { ProductList } from "../../../components/product-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"
import { READ_PRODUCTS } from "../../../../constants"

const ProductsPage = () => (
  <StorefrontLayout>
    <ProductList />
    {/* The editor of a product's description, over the list. */}
    <Outlet />
  </StorefrontLayout>
)

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.products.title" />,
  // The window's title.
  label: "storefrontStudio.products.title",
  translationNs: "translation",
  permissions: READ_PRODUCTS,
}

export default ProductsPage
