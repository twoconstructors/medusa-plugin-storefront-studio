import { Language as LanguageIcon } from "@medusajs/icons"
import { Badge, Button, Select, Tooltip } from "@medusajs/ui"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import type { Languages } from "../lib/api/languages"
import type { LanguageStatus } from "../lib/draft/translation-status"
import { useOriginalText } from "../lib/texts/use-original-text"

const ORIGINAL = "original"

/**
 * Chooses what a form shows, and in the page editor also the preview: the
 * original, or one of the store's other languages, each with how far it is.
 * Without any, there is no choice.
 */
export const LanguageSelect = ({
  languages: { languages, original },
  status = [],
  refusedIn = new Set(),
  inUseIn = new Set(),
  current,
  className = "sfs-editor-language",
  align = "end",
  isDisabled = false,
  onChoose,
}: {
  languages: Languages
  /** Without any, the list has only the names. */
  status?: LanguageStatus[]
  /** Where a value is not saved. `undefined` stands for the original. */
  refusedIn?: ReadonlySet<string | undefined>
  /** The same for where another page has the address. */
  inUseIn?: ReadonlySet<string | undefined>
  /** The code of a language. Missing for the original. */
  current: string | undefined
  className?: string
  /** The side on which the list starts. */
  align?: "start" | "end"
  /** While the form is being saved. */
  isDisabled?: boolean
  onChoose: (code: string | undefined) => void
}) => {
  const { t } = useTranslation()
  const originalText = useOriginalText(original?.name)
  const trigger = useRef<HTMLButtonElement>(null)
  if (languages.length === 0) {
    return null
  }
  /** What has to be solved first, before how far the language is matters. */
  const wrongIn = (code: string | undefined) =>
    refusedIn.has(code) ? (
      <Wrong>{t("storefrontStudio.editor.blocks.invalid")}</Wrong>
    ) : inUseIn.has(code) ? (
      <Wrong>{t("storefrontStudio.editor.translate.addressInUse")}</Wrong>
    ) : undefined
  const originalLabel = originalText("original")
  const name =
    languages.find(({ code }) => code === current)?.name ?? originalLabel

  return (
    <div className={className} data-translating={current !== undefined}>
      <Select
        value={current ?? ORIGINAL}
        disabled={isDisabled}
        onValueChange={(code) =>
          onChoose(code === ORIGINAL ? undefined : code)
        }
      >
        <Select.Trigger
          ref={trigger}
          aria-label={t("storefrontStudio.editor.translate.label")}
        >
          <span className="sfs-storefront-name">
            <LanguageIcon aria-hidden className="shrink-0 text-ui-fg-muted" />
            {/* Without the state, which only the list has. */}
            <Select.Value>{name}</Select.Value>
          </span>
        </Select.Trigger>
        <Select.Content
          align={align}
          className="sfs-language-menu"
          style={{ maxHeight: "var(--radix-select-content-available-height)" }}
          onCloseAutoFocus={(event) => {
            // The form takes clicks a moment before this. Whoever is in a field by
            // then stays there. Without the focus, it is the body or the dialog.
            if (!document.activeElement?.contains(trigger.current)) {
              event.preventDefault()
            }
          }}
        >
          <Select.Item value={ORIGINAL}>
            <span className="sfs-language">
              <span className="sfs-cut">{originalLabel}</span>
              {wrongIn(undefined)}
            </span>
          </Select.Item>
          <Select.Separator />
          {languages.map(({ code, name }) => (
            <Select.Item key={code} value={code}>
              <span className="sfs-language">
                <span className="sfs-cut">{name}</span>{" "}
                {wrongIn(code) ?? (
                  <LanguageState
                    status={status.find(({ locale }) => locale === code)}
                  />
                )}
              </span>
            </Select.Item>
          ))}
          <Select.Separator />
          <div className="sfs-hint sfs-language-note text-ui-fg-muted">
            {t("storefrontStudio.editor.translate.from")}
          </div>
        </Select.Content>
      </Select>
    </div>
  )
}

const Wrong = ({ children }: { children: string }) => (
  <Badge size="2xsmall" color="red" className="sfs-translations-badge">
    {children}
  </Badge>
)

/** What a language needs, that it is translated, or that the page is off in it. */
const LanguageState = ({
  status,
}: {
  status: LanguageStatus | undefined
}) => {
  const { t } = useTranslation()
  if (!status || (status.is_enabled && status.total === 0)) {
    return null
  }
  const needs = status.is_enabled ? <Needs {...status} /> : null
  return (
    needs ?? (
      <Badge size="2xsmall" className="sfs-translations-badge">
        {t("storefrontStudio.editor.translate.off")}
      </Badge>
    )
  )
}

/** What texts need in a language, or that they are translated. */
export const Needs = ({
  total,
  missing,
  outdated,
}: Pick<LanguageStatus, "total" | "missing" | "outdated">) => {
  const { t } = useTranslation()
  if (total === 0) {
    return null
  }
  const text = Object.entries({ missing, outdated })
    .filter(([, count]) => count > 0)
    .map(([need, count]) =>
      t(`storefrontStudio.pages.translations.${need}`, { count })
    )
    .join(", ")
  return (
    <Badge
      size="2xsmall"
      color={text ? "orange" : "grey"}
      className="sfs-translations-badge shrink-0"
    >
      {text || t("storefrontStudio.editor.translate.ready")}
    </Badge>
  )
}

/** In place of the choice, when it is not known which languages there are. */
export const LoadLanguages = ({
  isLoading,
  onLoad,
}: {
  isLoading: boolean
  onLoad: () => void
}) => {
  const { t } = useTranslation()
  return (
    <Tooltip side="bottom" content={t("storefrontStudio.languages.error")}>
      <Button
        type="button"
        size="small"
        variant="secondary"
        className="shrink-0"
        isLoading={isLoading}
        onClick={onLoad}
      >
        <LanguageIcon aria-hidden />
        {t("storefrontStudio.editor.translate.load")}
      </Button>
    </Tooltip>
  )
}
