import { Button, Drawer, Heading, Input } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { parseTarget } from "../../definitions/links"
import type { EditedItem } from "../lib/blocks"
import { itemFieldPath } from "../lib/draft-parts"
import type { Languages } from "../lib/languages"
import { useLinkTargets, type LinkTargets } from "../lib/link-targets"
import { asShown } from "../lib/use-page-title"
import { ActionButton } from "./action-button"
import { CONTROL, FormField } from "./form-field"
import { LinkChoiceFields, linkOf, toChoice, type LinkChoice } from "./link-drawer"
import { Tip } from "./publish-summary"

/** The names of the fields that an item of a menu has. */
export const LABEL = "label"
export const LINK = "link"

export type ItemValues = { label: string; link: string }

/** What was typed and is not saved, which outlives the drawer. */
export type UnsavedItem = { label?: string; choice?: LinkChoice }

const textIn = (item: EditedItem | undefined, name: string): string => {
  const value = item?.fields[name]
  return typeof value === "string" ? value : ""
}

/** What an item leads to, and what it is called. It is saved with its own button. */
export const MenuItemDrawer = ({
  item,
  listPath,
  errors,
  languages,
  unsaved,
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
  unsaved: { current: UnsavedItem }
  onSave: (values: ItemValues) => void
  /** Missing for a new one. */
  onRemove?: () => void
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.menus.editor.item.${key}`)
  const stored = { label: textIn(item, LABEL), link: textIn(item, LINK) }
  const [choice, setChoice] = useState(() =>
    unsaved.current.choice ??
    (item && stored.link === ""
      ? { kind: "heading" as const, values: {} }
      : toChoice(stored.link))
  )
  const [label, setLabel] = useState(unsaved.current.label ?? stored.label)
  const [isRefused, setRefused] = useState(false)

  const link = linkOf(choice)
  const target = link === null ? undefined : parseTarget(link)
  const names = useLinkTargets([
    link ?? "",
    ...Object.values(item?.translations ?? {}).map(
      (texts) => texts[LINK]?.value ?? ""
    ),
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
    ? t(`storefrontStudio.editor.linkTarget.missing.${choice.kind}`)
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
            ;(wrong ?? currentTarget.querySelector<HTMLElement>(CONTROL))?.focus()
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
          <Drawer.Body className="sfs-drawer-body">
            <LinkChoiceFields
              choice={choice}
              hasHeading
              isRefused={isRefused}
              error={errorAt(LINK, link === stored.link)}
              onChange={(choice) => {
                setRefused(false)
                setChoice(choice)
                unsaved.current = { ...unsaved.current, choice }
              }}
            />
            <FormField
              label={text("label")}
              isOptional={!needsLabel}
              error={errorAt(LABEL, label === stored.label)}
              hint={
                needsLabel
                  ? undefined
                  : text(
                      languages?.languages.length
                        ? "labelHint"
                        : "labelHintAlone"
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
                    unsaved.current = { ...unsaved.current, label: value }
                  }}
                />
              )}
            </FormField>
            {languages && languages.languages.length > 0 && !isEmpty && (
              <Visitors
                item={item}
                label={label}
                link={link ?? ""}
                names={names}
                languages={languages}
              />
            )}
            {target && <Tip>{text("hidden")}</Tip>}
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
          {/* The button is none for a form, so this lets Enter save. */}
          <SubmitOnEnter />
        </form>
      </Drawer.Content>
    </Drawer>
  )
}

const isTarget = (kind: string) => kind !== "heading" && kind !== "address"

const SubmitOnEnter = () => <button type="submit" hidden />

/** What the item is called in each language, as the storefront works it out. */
const Visitors = ({
  item,
  label,
  link,
  names,
  languages: { languages, original },
}: {
  item: EditedItem | undefined
  label: string
  link: string
  names: LinkTargets
  languages: Languages
}) => {
  const { t } = useTranslation()
  const ofTarget = names.find(link)
  const originalName = asShown(label) || ofTarget?.name || ""
  const nameIn = (code: string): string => {
    const own = item?.translations[code]
    const ownLink = own?.[LINK]?.value || link
    return (
      asShown(own?.[LABEL]?.value ?? "") ||
      asShown(label) ||
      (names.find(ownLink) ?? ofTarget)?.locales[code]?.name ||
      originalName
    )
  }
  const rows = [
    {
      code: "",
      language:
        original?.name ??
        t("storefrontStudio.editor.translate.original", { context: "unnamed" }),
      name: originalName,
    },
    ...languages.map(({ code, name }) => ({
      code,
      language: name,
      name: nameIn(code),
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
