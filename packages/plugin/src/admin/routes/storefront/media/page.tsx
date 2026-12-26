import { Outlet } from "react-router-dom"
import { MediaLibrary } from "../../../components/media-library"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"

const MediaPage = () => (
  <StorefrontLayout>
    <MediaLibrary />
    {/* An image, over the list. */}
    <Outlet />
  </StorefrontLayout>
)

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.media.title" />,
  // The window's title.
  label: "storefrontStudio.media.title",
  translationNs: "translation",
}

export default MediaPage
