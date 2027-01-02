import { Language as LanguageIcon } from "@medusajs/icons"
import { DropdownMenu } from "@medusajs/ui"
import { use, useId } from "react"
import { useTranslation } from "react-i18next"
import type { DraftBlock } from "../../definitions"
import { ORIGINAL } from "../../definitions/locales"
import { otherLocales, shownLocales, withLocale } from "../lib/draft/block-languages"
import { useTypeTexts } from "../lib/texts/type-texts"
import { LanguagesContext } from "../lib/texts/use-readable"
import { useLanguageNames } from "../lib/texts/use-shown-text"
import { MenuAction } from "./menu-action"

/**
 * The part of a block's menu that limits it to chosen languages. Each tick counts at
 * once, and the menu stays open for the next one. `undefined` where there is nothing
 * to choose, and until that is known.
 */
export function useBlockLanguages(
  { locales }: Pick<DraftBlock, "locales">,
  {
    isGone,
    onChange,
  }: {
    /** A block of a type that there is no longer stays as it is stored. */
    isGone: boolean
    onChange: (locales: DraftBlock["locales"]) => void
  }
) {
  const { t } = useTranslation()
  const about = useTypeTexts()
  const { locales: codes, state } = use(LanguagesContext)
  // In a store that has lost its languages, a block can be left without any.
  const hasNoChoice =
    codes.length === 0 && shownLocales(locales, codes).length > 0
  if (state === "loading" || (state === "known" && hasNoChoice)) {
    return undefined
  }
  if (!isGone && state === "known") {
    return <LanguageList locales={locales} onChange={onChange} />
  }
  return (
    <MenuAction
      icon={<LanguageIcon />}
      label={t("storefrontStudio.editor.blocks.languages.action")}
      reason={
        isGone
          ? t("storefrontStudio.editor.blocks.actions.isGone", about)
          : t("storefrontStudio.editor.blocks.languages.failed")
      }
    />
  )
}

const LanguageList = ({
  locales,
  onChange,
}: {
  locales: DraftBlock["locales"]
  onChange: (locales: DraftBlock["locales"]) => void
}) => {
  const { t } = useTranslation()
  const { locales: codes, original, nameOf } = use(LanguagesContext)
  const namesOf = useLanguageNames()
  const id = useId()
  /** As in the stylesheet. */
  const isPhone = window.matchMedia("(max-width: 760px)").matches
  const shown = shownLocales(locales, codes)
  // The original has its tick already, whatever its language is.
  const others = otherLocales(locales, codes).filter(
    (code) => code !== original?.code
  )

  return (
    <DropdownMenu.SubMenu>
      <DropdownMenu.SubMenuTrigger className="gap-x-2">
        <LanguageIcon />
        <span>{t("storefrontStudio.editor.blocks.languages.action")}</span>
      </DropdownMenu.SubMenuTrigger>
      <DropdownMenu.SubMenuContent
        className="sfs-dropdown sfs-block-languages"
        aria-describedby={`${id}-note`}
        // A phone has no room beside the menu, so there it is over it, below the
        // action that opened it.
        {...(isPhone
          ? { sideOffset: -212, alignOffset: 36 }
          : { sideOffset: 8, alignOffset: -9 })}
      >
        <DropdownMenu.Group aria-labelledby={`${id}-title`}>
          <DropdownMenu.Label
            id={`${id}-title`}
            className="sfs-block-languages-title text-ui-fg-muted"
          >
            {t("storefrontStudio.editor.blocks.languages.title")}
          </DropdownMenu.Label>
          {[ORIGINAL, ...codes].map((code) => {
            const isShown = shown.includes(code)
            const isLast = isShown && shown.length === 1
            return (
              <DropdownMenu.CheckboxItem
                key={code}
                checked={isShown}
                // Not `disabled`, or the keyboard could not get to the reason.
                aria-disabled={isLast || undefined}
                aria-describedby={isLast ? `${id}-last` : undefined}
                aria-labelledby={`${id}-${code}`}
                onSelect={(event) => {
                  event.preventDefault()
                  if (!isLast) {
                    onChange(withLocale(locales, codes, code, !isShown))
                  }
                }}
              >
                <div className="sfs-block-language">
                  <div id={`${id}-${code}`}>
                    {code === ORIGINAL
                      ? (original?.name ??
                        t("storefrontStudio.editor.translate.original_unnamed"))
                      : nameOf(code)}
                  </div>
                  {isLast && (
                    <div
                      id={`${id}-last`}
                      className="txt-compact-xsmall text-ui-fg-muted"
                    >
                      {t("storefrontStudio.editor.blocks.languages.last")}
                    </div>
                  )}
                </div>
              </DropdownMenu.CheckboxItem>
            )
          })}
        </DropdownMenu.Group>
        <div
          id={`${id}-note`}
          className="sfs-block-languages-note sfs-hint text-ui-fg-muted"
        >
          {others.length > 0 && (
            <p>
              {t("storefrontStudio.editor.blocks.languages.removed", {
                languages: namesOf(others),
              })}
            </p>
          )}
          <p>{t("storefrontStudio.editor.blocks.languages.others")}</p>
        </div>
      </DropdownMenu.SubMenuContent>
    </DropdownMenu.SubMenu>
  )
}
