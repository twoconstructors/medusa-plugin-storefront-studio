import { defineRouteConfig } from "@medusajs/admin-sdk"
import { NoPermissions } from "@medusajs/dashboard/hooks"
import { DocumentText } from "@medusajs/icons"
import { Navigate } from "react-router-dom"
import { Translated } from "../../components/translated"
import { useSectionGroups } from "../../lib/hooks/use-section-groups"

/** Leads to the first section that the user's role may open. */
const StorefrontPage = () => {
  const { groups, isLoading } = useSectionGroups()
  if (isLoading) {
    return null
  }
  const [first] = groups.flatMap(({ sections }) => sections)
  return first ? <Navigate to={first.path} replace /> : <NoPermissions />
}

// Without `permissions`, for which Medusa would want all of them: a role that only
// reads form messages needs the way in too.
export const config = defineRouteConfig({
  label: "storefrontStudio.menu.title",
  translationNs: "translation",
  icon: DocumentText,
})

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.menu.title" />,
}

export default StorefrontPage
