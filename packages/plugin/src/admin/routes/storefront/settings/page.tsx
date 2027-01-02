import { PluginVersion } from "../../../components/plugin-version"
import { SettingsForm } from "../../../components/settings-form"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"
import { READ_CONTENT } from "../../../../constants"

const SettingsPage = () => (
  <StorefrontLayout>
    <SettingsForm />
    <PluginVersion />
  </StorefrontLayout>
)

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.settings.title" />,
  // The window's title.
  label: "storefrontStudio.settings.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default SettingsPage
