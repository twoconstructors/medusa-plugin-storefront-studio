import { EntryEditorRoute } from "../../../../components/entry-editor-route"
import { READ_CONTENT } from "../../../../../constants"

const PageEditorPage = () => <EntryEditorRoute type="page" />

export const handle = {
  // The window's title.
  label: "storefrontStudio.editor.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default PageEditorPage
