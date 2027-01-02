import { EntryEditorRoute } from "../../../../components/entry-editor-route"
import { READ_CONTENT } from "../../../../../constants"

const PostEditorPage = () => <EntryEditorRoute type="post" />

export const handle = {
  // The window's title.
  label: "storefrontStudio.posts.editorTitle",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default PostEditorPage
