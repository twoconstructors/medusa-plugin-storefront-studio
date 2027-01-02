import type { ReactNode } from "react"
import { ReadOnlyContext } from "../lib/read-only"

/**
 * Around the fields of a draft. For a role that may not change content they are all
 * disabled, and can still be read, also by a screen reader.
 */
export const DraftFields = ({
  isReadOnly,
  children,
}: {
  isReadOnly: boolean
  children: ReactNode
}) => (
  <ReadOnlyContext value={isReadOnly}>
    <fieldset className="sfs-draft-fields" disabled={isReadOnly}>
      {children}
    </fieldset>
  </ReadOnlyContext>
)
