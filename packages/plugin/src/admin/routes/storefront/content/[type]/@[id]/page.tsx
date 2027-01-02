import { useParams } from "react-router-dom"
import { EntryEditorRoute } from "../../../../../components/entry-editor-route"
import { READ_CONTENT } from "../../../../../../constants"

const ContentEditorPage = () => {
  const { type = "" } = useParams()
  return <EntryEditorRoute key={type} type={type} />
}

export const handle = {
  // The window's title.
  label: "storefrontStudio.content.editorTitle",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default ContentEditorPage
