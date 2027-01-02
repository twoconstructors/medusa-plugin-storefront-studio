import { ArrowDown } from "@medusajs/icons"
import { Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useTypeTexts } from "../lib/texts/type-texts"
import type { Language } from "../lib/api/languages"
import type { LanguageStatus } from "../lib/draft/translation-status"
import { useOriginalText } from "../lib/texts/use-original-text"
import { ActionButton } from "./action-button"

/** How many texts of the page are translated, and the way to the next one. */
export const TranslationSummary = ({
  language,
  originalName,
  status: { is_enabled, total, missing, outdated },
  isHomepage,
  hasBlocks,
  inert,
  onNext,
}: {
  language: Language
  originalName: string | undefined
  status: LanguageStatus
  /** A homepage is there in every language, if need be in the original. */
  isHomepage: boolean
  hasBlocks: boolean
  inert: boolean
  onNext: () => void
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const originalText = useOriginalText(originalName)
  const done = total - missing

  return (
    <section
      aria-label={t("storefrontStudio.editor.translate.summary", {
        language: language.name,
      })}
      inert={inert}
      className="sfs-translation-summary bg-ui-bg-component shadow-elevation-card-rest rounded-lg"
    >
      <div className="flex items-center justify-between gap-x-2">
        <Text size="small" leading="compact" weight="plus">
          {total === 0
            ? t("storefrontStudio.editor.translate.nothing")
            : t("storefrontStudio.editor.translate.count", {
                done,
                count: total,
              })}
          {outdated > 0 &&
            `, ${t("storefrontStudio.pages.translations.outdated", { count: outdated })}`}
        </Text>
        <ActionButton
          variant="secondary"
          reason={
            missing === 0
              ? t("storefrontStudio.editor.translate.noneMissing")
              : undefined
          }
          onClick={onNext}
        >
          <ArrowDown aria-hidden />
          {t("storefrontStudio.editor.translate.next")}
        </ActionButton>
      </div>
      {/* The text above says the same. */}
      <div aria-hidden className="sfs-translation-bar">
        <div style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }} />
      </div>
      <span className="sfs-hint text-ui-fg-muted">
        {!is_enabled &&
          `${t("storefrontStudio.editor.translate.isOff", {
            language: language.name,
            ...about,
            context: isHomepage ? "homepage" : about.context,
          })} `}
        {/* It names what is only in the original, which are no blocks in the settings and in a menu. */}
        {originalText(
          about.context === "settings"
            ? "fallbackSettings"
            : about.context === "menu"
              ? "fallbackMenu"
              : hasBlocks
                ? about.context === "entry"
                  ? "fallbackBoth"
                  : "fallback"
                : "fallbackFields"
        )}
      </span>
    </section>
  )
}
