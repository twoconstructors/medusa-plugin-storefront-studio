import { useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import { PageEditor } from "../../../../components/page-editor"
import { NEW_PAGE, PAGES_PATH } from "../../../../lib/sections"

/**
 * One route for a new page and for a stored one: with two, the editor would
 * start over, and lose what is typed, when a new page gets its own address.
 */
const PageEditorPage = () => {
  const { id = NEW_PAGE } = useParams()
  const { search } = useLocation()
  const navigate = useNavigate()
  const [createdId, setCreatedId] = useState<string>()
  const isNew = id === NEW_PAGE || id === createdId

  return (
    <PageEditor
      key={isNew ? NEW_PAGE : id}
      pageId={isNew ? undefined : id}
      onCreated={(newId) => {
        setCreatedId(newId)
        navigate({ pathname: `${PAGES_PATH}/${newId}`, search }, { replace: true })
      }}
    />
  )
}

export const handle = {
  // The window's title.
  label: "storefrontStudio.editor.title",
  translationNs: "translation",
}

export default PageEditorPage
