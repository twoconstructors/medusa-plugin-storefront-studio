import { useParams } from "react-router-dom"
import { PluginVersion } from "../../../../components/plugin-version"
import { SettingsForm } from "../../../../components/settings-form"
import { StorefrontLayout } from "../../../../components/storefront-layout"
import { READ_CONTENT } from "../../../../../constants"

/** The settings of one sales channel. The id is theirs, and not the channel's. */
const ChannelSettingsPage = () => {
  const { id } = useParams()
  return (
    <StorefrontLayout>
      <SettingsForm key={id} id={id} />
      <PluginVersion />
    </StorefrontLayout>
  )
}

// The path above it has the breadcrumb already.
export const handle = {
  // The window's title.
  label: "storefrontStudio.settings.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default ChannelSettingsPage
