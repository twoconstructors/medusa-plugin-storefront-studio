import { useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import { listPath, NEW_ENTRY } from "../lib/sections"
import { EntryEditor } from "./entry-editor"

/**
 * One route for a new entry and for a stored one: with two, the editor would start
 * over, and lose what is typed, when a new entry gets its own address.
 */
export const EntryEditorRoute = ({ type }: { type: string }) => {
  const { id = NEW_ENTRY } = useParams()
  const { search } = useLocation()
  const navigate = useNavigate()
  const [createdId, setCreatedId] = useState<string>()
  const isNew = id === NEW_ENTRY || id === createdId

  return (
    <EntryEditor
      key={isNew ? NEW_ENTRY : id}
      type={type}
      entryId={isNew ? undefined : id}
      onCreated={(newId) => {
        setCreatedId(newId)
        void navigate(
          { pathname: `${listPath(type)}/${newId}`, search },
          { replace: true }
        )
      }}
    />
  )
}
