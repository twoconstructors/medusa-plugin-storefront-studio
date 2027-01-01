import { EntryEditorRoute } from "../../../../components/entry-editor-route"

const PostEditorPage = () => <EntryEditorRoute type="post" />

export const handle = {
  // The window's title.
  label: "storefrontStudio.posts.editorTitle",
  translationNs: "translation",
}

export default PostEditorPage
