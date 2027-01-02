import { useParams } from "react-router-dom"
import { EntryEditor } from "../../../../components/entry-editor"
import { READ_CONTENT } from "../../../../../constants"

/** The id is that of the description, and not of its product. */
const DescriptionEditorPage = () => {
  const { id } = useParams()
  return <EntryEditor key={id} type="product" entryId={id} />
}

export const handle = {
  // The window's title.
  label: "storefrontStudio.products.editor.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default DescriptionEditorPage
