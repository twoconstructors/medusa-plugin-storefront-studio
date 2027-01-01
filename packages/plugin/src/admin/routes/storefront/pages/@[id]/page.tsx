import { EntryEditorRoute } from "../../../../components/entry-editor-route"

const PageEditorPage = () => <EntryEditorRoute type="page" />

export const handle = {
  // The window's title.
  label: "storefrontStudio.editor.title",
  translationNs: "translation",
}

export default PageEditorPage
