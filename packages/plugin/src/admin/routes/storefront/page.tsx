import { defineRouteConfig } from "@medusajs/admin-sdk"
import { BuildingStorefront } from "@medusajs/icons"
import { Navigate } from "react-router-dom"
import { Translated } from "../../components/translated"

const StorefrontPage = () => <Navigate to="/storefront/pages" replace />

export const config = defineRouteConfig({
  label: "storefrontStudio.menu.title",
  translationNs: "translation",
  icon: BuildingStorefront,
})

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.menu.title" />,
}

export default StorefrontPage
