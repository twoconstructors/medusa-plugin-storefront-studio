import { useParams } from "react-router-dom"
import { ImageDrawer } from "../../../../components/image-drawer"
import { READ_IMAGES } from "../../../../../constants"

const ImagePage = () => {
  const { id = "" } = useParams()
  // Another image starts anew, without what was typed for this one.
  return <ImageDrawer key={id} imageId={id} />
}

export const handle = {
  // The window's title.
  label: "storefrontStudio.media.image.title",
  translationNs: "translation",
  permissions: READ_IMAGES,
}

export default ImagePage
