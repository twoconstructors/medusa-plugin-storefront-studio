import { Switch } from "@medusajs/ui"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { translationPath } from "../lib/draft-parts"
import type { Language } from "../lib/languages"
import type { LanguageStatus } from "../lib/translation-status"
import { LanguageState } from "./language-select"
import { SettingsSection } from "./settings-section"

/**
 * Switches the page on or off in each language of the store. The original is
 * always on, and without other languages there is nothing to switch.
 */
export const LanguageSwitches = ({
  languages,
  status,
  isHomepage,
  onChange,
}: {
  languages: Language[]
  status: LanguageStatus[]
  /** A homepage is there in every language, if need be in the original. */
  isHomepage: boolean
  onChange: (code: string, isOn: boolean) => void
}) => {
  const { t } = useTranslation()
  const id = useId()
  if (languages.length === 0) {
    return null
  }

  return (
    <SettingsSection
      id={id}
      title={t("storefrontStudio.editor.languages.title")}
      text={t("storefrontStudio.editor.languages.text", {
        context: isHomepage ? "homepage" : undefined,
      })}
    >
      <div className="sfs-language-switches">
        {languages.map(({ code, name }) => {
          const its = status.find(({ locale }) => locale === code)
          return (
            <label
              key={code}
              className="sfs-language-switch"
              data-path={translationPath("is_enabled", code)}
            >
              <span
                id={`${id}-${code}`}
                className="txt-compact-small-plus sfs-cut"
              >
                {name}
              </span>
              <span id={`${id}-${code}-state`} className="flex shrink-0">
                <LanguageState status={its} />
              </span>
              <Switch
                className="shrink-0"
                // Without the state, which would be part of its name.
                aria-labelledby={`${id}-${code}`}
                aria-describedby={`${id}-${code}-state`}
                checked={its?.is_enabled ?? true}
                onCheckedChange={(isOn) => onChange(code, isOn)}
              />
            </label>
          )
        })}
      </div>
    </SettingsSection>
  )
}
