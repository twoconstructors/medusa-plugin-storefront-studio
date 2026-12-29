import { SettingsForm } from "../../../components/settings-form"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"

const SettingsPage = () => (
  <StorefrontLayout>
    <SettingsForm />
  </StorefrontLayout>
)

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.settings.title" />,
  // The window's title.
  label: "storefrontStudio.settings.title",
  translationNs: "translation",
}

export default SettingsPage
