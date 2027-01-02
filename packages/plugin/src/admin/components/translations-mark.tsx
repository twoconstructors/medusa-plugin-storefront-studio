import { Badge, Tooltip } from "@medusajs/ui"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import type { Language } from "../lib/api/languages"
import {
  isNotStarted,
  sumUp,
  type LanguageStatus,
} from "../lib/draft/translation-status"

/**
 * How far an entry's translations are, over all languages. A tooltip has those
 * that need work, for a mouse, the keyboard and a finger. `languages` is missing
 * when they could not be loaded, and then their codes stand for their names.
 */
export const TranslationsMark = ({
  status,
  languages,
  isInColumn,
}: {
  status: LanguageStatus[]
  languages: Language[] | undefined
  /** Without a column that names it, it names itself, and only if work is left. */
  isInColumn: boolean
}) => {
  const { t } = useTranslation()
  const [isShown, setShown] = useState(false)
  const needsId = useId()
  const { state, ready, on, needWork } = sumUp(status)

  const text =
    state === "incomplete"
      ? t("storefrontStudio.pages.translations.some", { ready, total: on })
      : t(`storefrontStudio.pages.translations.${state}`)
  if (needWork.length === 0) {
    return isInColumn ? (
      <Badge size="2xsmall" className="sfs-translations-badge">
        {text}
      </Badge>
    ) : null
  }

  const needsOf = (language: LanguageStatus) => {
    if (isNotStarted(language)) {
      return t("storefrontStudio.pages.translations.untouched")
    }
    const { missing, outdated } = language
    return Object.entries({ missing, outdated })
      .filter(([, count]) => count > 0)
      .map(([need, count]) =>
        t(`storefrontStudio.pages.translations.${need}`, { count })
      )
      .join(", ")
  }
  const lines = needWork.map((language) => ({
    code: language.locale,
    name:
      languages?.find(({ code }) => code === language.locale)?.name ??
      language.locale,
    needs: needsOf(language),
  }))
  return (
    <>
      <Tooltip
        align="start"
        sideOffset={6}
        maxWidth={320}
        collisionPadding={8}
        // With many languages, it can be higher than the screen.
        style={{
          maxHeight: "var(--radix-tooltip-content-available-height)",
          overflowY: "auto",
        }}
        content={lines.map(({ code, name, needs }) => (
          <div key={code} className="sfs-translations-need">
            <span className="text-ui-fg-base">{name}</span>{" "}
            <span>{needs}</span>
          </div>
        ))}
        open={isShown}
        onOpenChange={setShown}
      >
        <button
          type="button"
          aria-describedby={needsId}
          className="sfs-translations-mark rounded-md outline-hidden focus-visible:shadow-borders-focus"
          onClick={(event) => {
            // Or the click would hide it again. A tap opens it only here.
            event.preventDefault()
            setShown(true)
          }}
        >
          <Badge
            size="2xsmall"
            // As drawn: only work that was begun stands out.
            color={state === "incomplete" ? "orange" : "grey"}
            className="sfs-translations-badge"
          >
            {isInColumn
              ? text
              : t("storefrontStudio.pages.translations.named", { text })}
          </Badge>
        </button>
      </Tooltip>
      <span id={needsId} hidden>
        {lines.map(({ name, needs }) => `${name}: ${needs}`).join("; ")}
      </span>
    </>
  )
}
