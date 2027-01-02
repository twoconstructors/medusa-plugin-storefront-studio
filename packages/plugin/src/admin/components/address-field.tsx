import { ArrowUturnLeft } from "@medusajs/icons"
import { Input } from "@medusajs/ui"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { asAddress, readAddress } from "../lib/draft/address-input"
import {
  partOf,
  translationPath,
  type EditedContent,
} from "../lib/draft/draft-parts"
import type { OldAddress } from "../lib/api/entries"
import type { Language, Languages } from "../lib/api/languages"
import { useExamples } from "../lib/texts/type-texts"
import { useOriginalText } from "../lib/texts/use-original-text"
import { FormField } from "./form-field"
import { SettingsSection } from "./settings-section"
import { toText } from "../lib/draft/to-text"

export const AddressField = ({
  label,
  path = "slug",
  slug,
  placeholder,
  error,
  hint,
  original,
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
  /** In a language: the original's, above its own. */
  original?: string
  isLabelHidden?: boolean
  onChange: (slug: string) => void
}) => (
  <FormField
    label={label}
    path={path}
    error={error}
    hint={hint}
    original={original}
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
 * The address in the language that the form is in, and those that the page had there.
 * Without one here, there is nothing to show.
 */
export const AddressSettings = ({
  content,
  language,
  languages,
  oldAddresses,
  isLive,
  hasOriginal,
  hint,
  errors,
  onChange,
}: {
  content: EditedContent
  /** Missing for the original. */
  language: Language | undefined
  /** Missing while they are not known. */
  languages: Languages | undefined
  /** `null` when they could not be loaded. */
  oldAddresses: OldAddress[] | null
  isLive: boolean
  /** Whether the original's is here. If not, it is in Content. */
  hasOriginal: boolean
  /** Below the original's. */
  hint: string | undefined
  /** By path, why an address is refused or could not be published. */
  errors: Record<string, ContentError>
  onChange: (path: string, slug: string) => void
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(languages?.original?.name)
  const examples = useExamples()
  const id = useId()
  if (!language && !hasOriginal) {
    return null
  }
  const hasOthers = Boolean(languages?.languages.length)
  const title = t("storefrontStudio.editor.address.title")
  const path = language ? translationPath("slug", language.code) : "slug"
  const slug = toText(partOf(content, path))

  return (
    <SettingsSection
      id={id}
      title={title}
      text={t("storefrontStudio.editor.address.text")}
    >
      {language ? (
        <AddressField
          key={language.code}
          label={language.name}
          path={path}
          slug={slug}
          // What an empty one means.
          placeholder={asAddress(content.slug)}
          error={errors[path]}
          original={
            content.slug === ""
              ? originalText("empty")
              : originalText("text", { text: asAddress(content.slug) })
          }
          hint={originalText(slug === "" ? "sameAddress" : "addressHint")}
          onChange={(slug) => onChange(path, slug)}
        />
      ) : (
        <AddressField
          // The heading says it when there is no other.
          isLabelHidden={!hasOthers}
          label={
            hasOthers
              ? (languages?.original?.name ?? originalText("original"))
              : title
          }
          slug={slug}
          placeholder={examples.address}
          error={errors.slug}
          hint={hint}
          onChange={(slug) => onChange("slug", slug)}
        />
      )}
      <OldAddresses
        addresses={oldAddresses}
        isLive={isLive}
        language={language}
        hasOthers={hasOthers}
      />
    </SettingsSection>
  )
}

/** The addresses that the page had in the language of the form, to read only. */
const OldAddresses = ({
  addresses,
  isLive,
  language,
  hasOthers,
}: {
  addresses: OldAddress[] | null
  isLive: boolean
  /** Missing for the original. */
  language: Language | undefined
  /** Whether the store has more languages than the original's. */
  hasOthers: boolean
}) => {
  const { t } = useTranslation()
  const id = useId()
  const shown = addresses?.filter(({ locale, slug }) =>
    language
      ? locale === language.code &&
        // One of the original counts in every language, and is shown there.
        !addresses.some(
          (other) => other.locale === null && other.slug === slug
        )
      : locale === null
  )
  if (shown?.length === 0) {
    return null
  }
  return (
    <div className="flex flex-col gap-y-1">
      <h3 id={id} className="txt-compact-small-plus">
        {t("storefrontStudio.editor.address.old.title")}
      </h3>
      {shown && (
        <ul
          aria-labelledby={id}
          className="sfs-old-addresses txt-compact-small shadow-elevation-card-rest rounded-lg"
        >
          {shown.map(({ locale, slug }) => (
            <li
              key={`${locale}/${slug}`}
            >
              <ArrowUturnLeft aria-hidden className="text-ui-fg-muted" />
              <span className="sfs-old-address">
                {asAddress(slug)}
              </span>
              {hasOthers && (
                <span className="sfs-hint text-ui-fg-muted">
                  {language?.name ??
                    t("storefrontStudio.editor.address.old.everywhere")}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <span className="sfs-hint text-ui-fg-muted">
        {t(
          `storefrontStudio.editor.address.old.${shown ? "text" : "failed"}`,
          // Without one, no page is there to be sent to.
          { context: shown && !isLive ? "offline" : undefined }
        )}
      </span>
    </div>
  )
}
