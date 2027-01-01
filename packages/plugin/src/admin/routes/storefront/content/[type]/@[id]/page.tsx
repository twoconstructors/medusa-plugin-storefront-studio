import { useParams } from "react-router-dom"
import { EntryEditorRoute } from "../../../../../components/entry-editor-route"

const ContentEditorPage = () => {
  const { type = "" } = useParams()
  return <EntryEditorRoute key={type} type={type} />
}

export const handle = {
  // The window's title.
  label: "storefrontStudio.content.editorTitle",
  translationNs: "translation",
}

export default ContentEditorPage
