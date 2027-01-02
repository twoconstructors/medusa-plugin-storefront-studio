import { useParams } from "react-router-dom"
import { RedirectDrawer } from "../../../../components/redirect-drawer"
import { RedirectImportDrawer } from "../../../../components/redirect-import-drawer"
import { IMPORT, NEW_ENTRY } from "../../../../lib/sections"
import { READ_CONTENT } from "../../../../../constants"

/** One route for all three, so that what closes one never loads the list anew. */
const RedirectPage = () => {
  const { id = NEW_ENTRY } = useParams()
  return id === IMPORT ? (
    <RedirectImportDrawer />
  ) : (
    <RedirectDrawer key={id} id={id === NEW_ENTRY ? undefined : id} />
  )
}

export const handle = {
  // The window's title.
  label: "storefrontStudio.redirects.title",
  translationNs: "translation",
  permissions: READ_CONTENT,
}

export default RedirectPage
