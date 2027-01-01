import { EntryEditorRoute } from "../../../../components/entry-editor-route"

const PostEditorPage = () => <EntryEditorRoute type="post" />

export const handle = {
  // The window's title.
  label: "storefrontStudio.editor.title_entry",
  translationNs: "translation",
}

export default PostEditorPage
