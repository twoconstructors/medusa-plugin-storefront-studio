import { Switch } from "@medusajs/ui"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { translationPath } from "../lib/draft/draft-parts"
import type { Language } from "../lib/api/languages"
import { useTypeTexts } from "../lib/texts/type-texts"

/** Switches the page on or off in the language that is chosen. The original is always on. */
export const LanguageSwitch = ({
  language: { code, name },
  isOn,
  isHomepage,
  onChange,
}: {
  language: Language
  isOn: boolean
  /** A homepage is there in every language, if need be in the original. */
  isHomepage: boolean
  onChange: (isOn: boolean) => void
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const id = useId()

  return (
    <div
      className="sfs-section"
      data-path={translationPath("is_enabled", code)}
    >
      <label className="sfs-language-switch">
        <span className="sfs-language-switch-text">
          <span id={id} className="txt-compact-medium-plus">
            {t("storefrontStudio.editor.languages.show", {
              ...about,
              language: name,
            })}
          </span>
          <span id={`${id}-text`} className="sfs-hint text-ui-fg-muted">
            {t("storefrontStudio.editor.languages.text", {
              language: name,
              context: isHomepage ? "homepage" : undefined,
            })}
          </span>
        </span>
        <Switch
          className="shrink-0"
          // Without the text, which would be part of its name.
          aria-labelledby={id}
          aria-describedby={`${id}-text`}
          checked={isOn}
          onCheckedChange={onChange}
        />
      </label>
    </div>
  )
}
