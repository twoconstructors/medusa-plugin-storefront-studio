import { EntryEditorRoute } from "../../../../components/entry-editor-route"
import { READ_CONTENT } from "../../../../../constants"

const CategoryEditorPage = () => <EntryEditorRoute type="post_category" />

export const handle = {
  // The window's title.
  label: "storefrontStudio.categories.editorTitle",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default CategoryEditorPage
