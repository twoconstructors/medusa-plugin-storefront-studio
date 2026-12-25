import { StatusBadge, Tooltip } from "@medusajs/ui"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import type { Language } from "../lib/languages"
import { sumUp, type LanguageStatus } from "../lib/translation-status"

const stateColors = {
  ready: "green",
  incomplete: "orange",
  not_started: "grey",
} as const

/**
 * How far an entry's translations are, over all languages. A tooltip has those
 * that need work, for a mouse, the keyboard and a finger. `languages` is missing
 * when they could not be loaded, and then their codes stand for their names.
 */
export const TranslationsMark = ({
  status,
  languages,
}: {
  status: LanguageStatus[]
  languages: Language[] | undefined
}) => {
  const { t } = useTranslation()
  const [isShown, setShown] = useState(false)
  const needsId = useId()
  const { state, ready, on, needWork } = sumUp(status)

  const badge = (
    <StatusBadge color={stateColors[state]}>
      {state === "incomplete"
        ? t("storefrontStudio.pages.translations.some", { ready, total: on })
        : t(`storefrontStudio.pages.translations.${state}`)}
    </StatusBadge>
  )
  if (needWork.length === 0) {
    return badge
  }

  const lines = needWork.map(({ locale, missing, outdated }) => {
    const needs = Object.entries({ missing, outdated })
      .filter(([, count]) => count > 0)
      .map(([need, count]) =>
        t(`storefrontStudio.pages.translations.${need}`, { count })
      )
    return t("storefrontStudio.pages.translations.language", {
      name: languages?.find(({ code }) => code === locale)?.name ?? locale,
      needs: needs.join(", "),
    })
  })
  return (
    <>
      <Tooltip
        maxWidth={320}
        collisionPadding={8}
        // With many languages, it can be higher than the screen.
        style={{
          maxHeight: "var(--radix-tooltip-content-available-height)",
          overflowY: "auto",
        }}
        content={lines.map((line, index) => (
          <div key={needWork[index].locale}>{line}</div>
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
          {badge}
        </button>
      </Tooltip>
      <span id={needsId} hidden>
        {lines.join("; ")}
      </span>
    </>
  )
}
