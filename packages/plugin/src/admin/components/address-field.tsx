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
import { useExamples } from "../lib/edited-type"
import type { OldAddress } from "../lib/entries"
import type { Language, Languages } from "../lib/languages"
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
  placeholder: string | undefined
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
  languageName,
  oldAddresses,
  isLive,
  isPublished,
  errors,
  onChange,
}: {
  content: EditedContent
  /** Missing while they are not known. */
  languages: Languages | undefined
  languageName: (code: string) => string
  /** `null` when they could not be loaded. */
  oldAddresses: OldAddress[] | null
  isLive: boolean
  /** Now, or ever. The original's address is in Content before. */
  isPublished: boolean
  /** By path, why an address is refused or could not be published. */
  errors: Record<string, ContentError>
  onChange: (path: string, slug: string) => void
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(languages?.original?.name)
  const examples = useExamples()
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
          placeholder={examples.address}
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
      <OldAddresses
        addresses={oldAddresses}
        isLive={isLive}
        languages={languages?.languages}
        languageName={languageName}
      />
    </SettingsSection>
  )
}

/** The addresses that the page had, to read only. */
const OldAddresses = ({
  addresses,
  isLive,
  languages,
  languageName,
}: {
  addresses: OldAddress[] | null
  isLive: boolean
  /** Missing while they are not known. */
  languages: Language[] | undefined
  languageName: (code: string) => string
}) => {
  const { t } = useTranslation()
  const id = useId()
  const shown = addresses?.filter(
    ({ locale, slug }) =>
      locale === null ||
      // One of a language that the store does not have any more leads nowhere,
      // and one of the original counts in every language.
      ((!languages || languages.some(({ code }) => code === locale)) &&
        !addresses.some(
          (other) => other.locale === null && other.slug === slug
        ))
  )
  if (shown?.length === 0) {
    return null
  }
  return (
    <div className="flex flex-col gap-y-1">
      <h3 id={id} className="txt-compact-small-plus">
        {t("storefrontStudio.editor.address.old.title")}
      </h3>
      <span className="sfs-hint text-ui-fg-muted">
        {t(
          `storefrontStudio.editor.address.old.${shown ? "text" : "failed"}`,
          // Without one, no page is there to be sent to.
          { context: shown && !isLive ? "offline" : undefined }
        )}
      </span>
      {shown && (
        <ul
          aria-labelledby={id}
          className="txt-compact-small flex flex-col gap-y-1"
        >
          {shown.map(({ locale, slug }) => (
            <li
              key={`${locale}/${slug}`}
              className="flex justify-between gap-x-2"
            >
              <span style={{ overflowWrap: "anywhere" }}>
                {asAddress(slug)}
              </span>
              {(locale !== null || Boolean(languages?.length)) && (
                <span className="text-ui-fg-muted">
                  {locale === null
                    ? t("storefrontStudio.editor.address.old.everywhere")
                    : languageName(locale)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
