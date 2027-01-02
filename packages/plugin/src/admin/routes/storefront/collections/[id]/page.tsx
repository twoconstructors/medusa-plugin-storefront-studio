import { useParams } from "react-router-dom"
import { EntryEditor } from "../../../../components/entry-editor"
import { StudioStyles } from "../../../../components/studio-styles"
import { READ_CONTENT } from "../../../../../constants"

/**
 * The id is that of the content, and not of its collection. There is no list of ours that
 * it could open over.
 */
const CollectionEditorPage = () => {
  const { id } = useParams()
  return (
    <>
      <StudioStyles />
      <EntryEditor key={id} type="collection" entryId={id} />
    </>
  )
}

export const handle = {
  // The window's title.
  label: "storefrontStudio.collections.editor.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default CollectionEditorPage
