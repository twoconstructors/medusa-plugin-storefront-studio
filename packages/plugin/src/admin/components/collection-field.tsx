import { Trash } from "@medusajs/icons"
import { IconButton } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { plainTextOf } from "../lib/draft/plain-rich-text"
import { useReferenceNames } from "../lib/api/products"
import { idsIn, isCollectionId } from "../lib/references"
import type { ControlProps } from "./form-field"
import { NamesFailure } from "./names-failure"
import { SearchedChoice } from "./searched-choice"

/** A collection of Medusa, with a way to take it out. */
export const CollectionField = ({
  id,
  "aria-invalid": isInvalid,
  "aria-describedby": describedBy,
  label,
  error,
  value,
  onChange,
}: ControlProps & {
  label: string
  /** Why its value was refused. */
  error: ContentError | undefined
  /** The id of the collection, or `""`. There may be no such collection. */
  value: string
  onChange: (value: string) => void
}) => {
  const { t } = useTranslation()
  const names = useReferenceNames("collection", idsIn(value), error)
  const isGone = value !== "" && names.isGone(value)
  const name =
    value === ""
      ? t("storefrontStudio.editor.collection.choose")
      : isGone && !isCollectionId(value)
        ? // From when the field was one for a text.
          plainTextOf(value)
        : names.textOf(value)

  return (
    <>
      <div className="flex items-center gap-x-1">
        <SearchedChoice
          id={id}
          aria-invalid={isInvalid}
          aria-describedby={describedBy}
          label={label}
          kind="collection"
          value={value}
          name={name}
          isGone={isGone}
          onChange={onChange}
        />
        {value !== "" && (
          <IconButton
            type="button"
            size="small"
            variant="transparent"
            className="sfs-collection-bin shrink-0 text-ui-fg-muted"
            aria-label={t("storefrontStudio.editor.image.removeLabel", {
              label,
            })}
            onClick={() => {
              onChange("")
              document.getElementById(id)?.focus()
            }}
          >
            <Trash />
          </IconButton>
        )}
      </div>
      {names.error && (
        <NamesFailure kind="collection" names={names} fieldId={id} />
      )}
    </>
  )
}
