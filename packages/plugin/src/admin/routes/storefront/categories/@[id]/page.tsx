import { EntryEditorRoute } from "../../../../components/entry-editor-route"

const CategoryEditorPage = () => <EntryEditorRoute type="post_category" />

export const handle = {
  // The window's title.
  label: "storefrontStudio.categories.editorTitle",
  translationNs: "translation",
}

export default CategoryEditorPage
