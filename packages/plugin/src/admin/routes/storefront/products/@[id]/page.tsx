import { useParams } from "react-router-dom"
import { EntryEditor } from "../../../../components/entry-editor"

/** The id is that of the description, and not of its product. */
const DescriptionEditorPage = () => {
  const { id } = useParams()
  return <EntryEditor key={id} type="product" entryId={id} />
}

export const handle = {
  // The window's title.
  label: "storefrontStudio.products.editor.title",
  translationNs: "translation",
}

export default DescriptionEditorPage
