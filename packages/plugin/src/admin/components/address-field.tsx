import { Input } from "@medusajs/ui"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { asAddress, readAddress } from "../lib/address-input"
import {
  partOf,
  translationPath,
  type EditedContent,
} from "../lib/draft-parts"
import type { Languages } from "../lib/languages"
import { useOriginalText } from "../lib/use-original-text"
import { FormField } from "./form-field"
import { SettingsSection } from "./settings-section"

export const AddressField = ({
  label,
  path = "slug",
  slug,
  placeholder,
  error,
  hint,
  isLabelHidden,
  onChange,
}: {
  label: string
  /** As `DraftStore` has it. */
  path?: string
  slug: string
  placeholder: string
  error: ContentError | undefined
  hint?: string
  isLabelHidden?: boolean
  onChange: (slug: string) => void
}) => (
  <FormField
    label={label}
    path={path}
    error={error}
    hint={hint}
    isLabelHidden={isLabelHidden}
  >
    {(control) => (
      <Input
        {...control}
        className="sfs-input"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={placeholder}
        value={asAddress(slug)}
        onChange={({ target }) => {
          const { value, selectionStart } = target
          const read = readAddress(value, selectionStart ?? value.length, slug)
          const shown = asAddress(read.slug)
          if (value !== shown) {
            // Before React does it, which would move the cursor to the end.
            target.value = shown
            target.setSelectionRange(read.caret, read.caret)
          }
          onChange(read.slug)
        }}
      />
    )}
  </FormField>
)

/**
 * The address of the original, once the page was published, and the one in each
 * language of the store. Without either, there is nothing to show.
 */
export const AddressSettings = ({
  content,
  languages,
  isPublished,
  errors,
  onChange,
}: {
  content: EditedContent
  /** Missing while they are not known. */
  languages: Languages | undefined
  /** Now, or ever. The original's address is in Content before. */
  isPublished: boolean
  /** By path, why an address is refused or could not be published. */
  errors: Record<string, ContentError>
  onChange: (path: string, slug: string) => void
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(languages?.original?.name)
  const id = useId()
  const others = languages?.languages ?? []
  if (!isPublished && others.length === 0) {
    return null
  }

  return (
    <SettingsSection
      id={id}
      title={t("storefrontStudio.editor.address.title")}
      text={
        isPublished
          ? t("storefrontStudio.editor.address.text")
          : originalText("addressInContent")
      }
    >
      {isPublished && (
        <AddressField
          // The heading says it when there is no other.
          isLabelHidden={others.length === 0}
          label={
            others.length === 0
              ? t("storefrontStudio.editor.address.title")
              : (languages?.original?.name ?? originalText("original"))
          }
          slug={content.slug}
          placeholder={t("storefrontStudio.editor.address.example")}
          error={errors.slug}
          onChange={(slug) => onChange("slug", slug)}
        />
      )}
      {others.map(({ code, name }) => {
        const path = translationPath("slug", code)
        const slug = String(partOf(content, path))
        return (
          <AddressField
            key={code}
            label={name}
            path={path}
            slug={slug}
            // What an empty one means.
            placeholder={asAddress(content.slug)}
            error={errors[path]}
            hint={slug === "" ? originalText("sameAddress") : undefined}
            onChange={(slug) => onChange(path, slug)}
          />
        )
      })}
    </SettingsSection>
  )
}
