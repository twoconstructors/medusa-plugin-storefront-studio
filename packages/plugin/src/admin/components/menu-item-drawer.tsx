import { Button, Drawer, Heading, Input } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { parseTarget } from "../../definitions/links"
import type { EditedItem } from "../lib/draft/blocks"
import { itemFieldPath, translationPath } from "../lib/draft/draft-parts"
import type { Languages } from "../lib/api/languages"
import { kindKey } from "../lib/link-kinds"
import { useLinkTargets, type LinkTargets } from "../lib/api/link-targets"
import {
  LABEL,
  LINK,
  linksOf,
  namedItem,
  nameIn,
  type NamedItem,
} from "../lib/texts/menu-names"
import { useTextsOf } from "../lib/texts/type-texts"
import { asShown } from "../lib/texts/use-page-title"
import { ActionButton } from "./action-button"
import { CONTROL, focusField, FormField } from "./form-field"
import {
  Follows,
  LinkChoiceFields,
  linkOf,
  missingKey,
  toChoice,
  type LinkChoice,
} from "./link-drawer"
import { TranslationField, type Translating } from "./translation-fields"

export type ItemValues = { label: string; link: string }

/** What was typed and is not saved, which outlives the drawer. */
export type UnsavedItem = { label?: string; choice?: LinkChoice }

/** What an item leads to, and what it is called. It is saved with its own button. */
export const MenuItemDrawer = ({
  item,
  listPath,
  errors,
  languages,
  unsaved,
  onTyped,
  onSave,
  onRemove,
  onClose,
  onCloseAutoFocus,
}: {
  /** Missing for a new one. */
  item: EditedItem | undefined
  /** Of the list that it is in. */
  listPath: string
  /** By path. */
  errors: Record<string, ContentError>
  /** Missing when it is not known which there are. */
  languages: Languages | undefined
  /** Another dialog can take the drawer's place, such as after someone else's save. */
  unsaved: UnsavedItem
  onTyped: (typed: UnsavedItem) => void
  onSave: (values: ItemValues) => void
  /** Missing for a new one. */
  onRemove?: () => void
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.menus.editor.item.${key}`)
  const textsOf = useTextsOf()
  const stored = item ? namedItem(item) : { label: "", link: "" }
  const translations = item?.translations ?? {}
  const [choice, setChoice] = useState(
    () =>
      unsaved.choice ??
      (item && stored.link === ""
        ? { kind: "heading" as const, values: {} }
        : toChoice(stored.link))
  )
  const [label, setLabel] = useState(unsaved.label ?? stored.label)
  const [isRefused, setRefused] = useState(false)

  const link = linkOf(choice)
  const target = link === null ? undefined : parseTarget(link)
  const names = useLinkTargets([
    link ?? "",
    ...linksOf({ ...stored, translations }),
  ])
  const targetName = (target && link && names.find(link)?.name) || ""
  const isEmpty =
    choice.kind !== "heading" &&
    (choice.values[choice.kind] ?? "").trim() === ""
  // A heading and a typed address have no name that could stand in.
  const needsLabel = !isTarget(choice.kind)
  /** Why the server refused it, until it is another one. */
  const errorAt = (name: string, isSame: boolean) =>
    item && isSame ? errors[itemFieldPath(listPath, item.key, name)] : undefined

  const reason = isEmpty
    ? t(missingKey(choice.kind), textsOf(choice.kind))
    : needsLabel && asShown(label) === ""
      ? text("needsLabel")
      : undefined
  const submit = () => {
    if (reason !== undefined) {
      return
    }
    if (link === null) {
      setRefused(true)
    } else {
      onSave({ label: label.trim(), link })
    }
  }

  return (
    <Drawer open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Drawer.Content
        className="sfs-side-drawer sfs-link-drawer"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) {
            const { currentTarget } = event
            const wrong = currentTarget.querySelector<HTMLElement>(
              '[aria-invalid="true"]'
            )
            ;(
              wrong ?? currentTarget.querySelector<HTMLElement>(CONTROL)
            )?.focus()
          }
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{text(item ? "edit" : "add")}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <form
          noValidate
          className="flex flex-1 flex-col overflow-hidden"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          {/* The button is none for a form, so this lets Enter save. */}
          <button type="submit" hidden />
          <Drawer.Body className="sfs-drawer-body">
            <LinkChoiceFields
              choice={choice}
              hasHeading
              isRefused={isRefused}
              error={errorAt(LINK, link === stored.link)}
              onChange={(choice) => {
                setRefused(false)
                setChoice(choice)
                onTyped({ choice })
              }}
            />
            <FormField
              label={text("label")}
              isOptional={!needsLabel}
              error={errorAt(LABEL, label === stored.label)}
              hint={
                needsLabel
                  ? undefined
                  : t(
                      `storefrontStudio.menus.editor.item.${
                        languages?.languages.length
                          ? "labelHint"
                          : "labelHintAlone"
                      }.${kindKey(choice.kind)}`,
                      textsOf(choice.kind)
                    )
              }
            >
              {(control) => (
                <Input
                  {...control}
                  className="sfs-input"
                  autoComplete="off"
                  placeholder={targetName}
                  value={label}
                  onChange={({ target: { value } }) => {
                    setLabel(value)
                    onTyped({ label: value })
                  }}
                />
              )}
            </FormField>
            {languages && languages.languages.length > 0 && !isEmpty && (
              <Visitors
                item={{ label, link: link ?? "", translations }}
                names={names}
                languages={languages}
              />
            )}
            {isTarget(choice.kind) && (
              <Follows kind={choice.kind}>{text("hidden")}</Follows>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            {onRemove && (
              <Button
                type="button"
                size="small"
                variant="transparent"
                className="sfs-remove-link text-ui-fg-error"
                onClick={onRemove}
              >
                {text("remove")}
              </Button>
            )}
            <Button
              type="button"
              size="small"
              variant="secondary"
              onClick={onClose}
            >
              {t("storefrontStudio.dialog.cancel")}
            </Button>
            <ActionButton reason={reason} onClick={submit}>
              {text("save")}
            </ActionButton>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  )
}

/**
 * What an item is called and leads to in a language. It is saved as it is typed, like
 * every other translation, because each one is a text of its own beside its original.
 */
export const MenuItemTranslation = ({
  item,
  listPath,
  translating,
  languages,
  focusPath,
  onClose,
  onCloseAutoFocus,
}: {
  item: EditedItem
  /** Of the list that it is in. */
  listPath: string
  translating: Translating
  languages: Languages
  /** Of the text to begin with, if it is about one. */
  focusPath?: string
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string, values: Record<string, string> = {}) =>
    t(`storefrontStudio.menus.editor.item.${key}`, values)
  const named = namedItem(item)
  const names = useLinkTargets(linksOf(named))
  const labelPath = itemFieldPath(listPath, item.key, LABEL)
  const linkPath = itemFieldPath(listPath, item.key, LINK)
  const ownLinkPath = translationPath(linkPath, translating.language.code)
  // A heading has no link in any language. One that is there all the same, such as by
  // an edit in Medusa, has to be shown, to be settled or taken out.
  const hasLink =
    named.link !== "" ||
    Boolean(item.translations[translating.language.code]?.[LINK]) ||
    translating.edits.has(ownLinkPath) ||
    translating.errors[ownLinkPath] !== undefined

  return (
    <Drawer open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Drawer.Content
        className="sfs-side-drawer sfs-link-drawer sfs-draft-drawer"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          focusField(
            focusPath ?? translationPath(labelPath, translating.language.code)
          )
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">
              {text("translate", { language: translating.language.name })}
            </Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="sfs-drawer-body">
          <TranslationField
            label={text("label")}
            kind="text"
            originalPath={labelPath}
            translating={translating}
            hint={parseTarget(named.link) ? text("translateHint") : undefined}
          />
          {hasLink && (
            <TranslationField
              label={text("link")}
              kind="link"
              originalPath={linkPath}
              translating={translating}
              hasTargets
            />
          )}
          <Visitors item={named} names={names} languages={languages} />
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            type="button"
            size="small"
            variant="secondary"
            onClick={onClose}
          >
            {text("done")}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

const isTarget = (kind: string) => kind !== "heading" && kind !== "address"

/** What the item is called in each language, as the storefront works it out. */
const Visitors = ({
  item,
  names,
  languages: { languages, original },
}: {
  item: NamedItem
  names: LinkTargets
  languages: Languages
}) => {
  const { t } = useTranslation()
  const rows = [
    {
      code: "",
      language:
        original?.name ??
        t("storefrontStudio.editor.translate.original", { context: "unnamed" }),
      name: nameIn(item, names),
    },
    ...languages.map(({ code, name }) => ({
      code,
      language: name,
      name: nameIn(item, names, { locale: code }),
    })),
  ]
  return (
    <table className="sfs-visitors shadow-elevation-card-rest rounded-lg">
      <caption className="txt-compact-small-plus text-ui-fg-muted">
        {t("storefrontStudio.menus.editor.item.visitors")}
      </caption>
      <tbody>
        {rows.map(({ code, language, name }) => (
          <tr key={code} className="border-t">
            <th scope="row" className="font-normal text-ui-fg-muted">
              {language}
            </th>
            <td>{name || "-"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
