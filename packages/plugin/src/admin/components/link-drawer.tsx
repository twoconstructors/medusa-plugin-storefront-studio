import { Button, Drawer, Heading, Input, Select, Text } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { parseLink, parseTarget, type TargetKind } from "../../definitions/links"
import { choiceTexts } from "../lib/choices"
import { kindKey, useLinkKinds } from "../lib/link-kinds"
import { toLink, useLinkTargets } from "../lib/link-targets"
import { ActionButton } from "./action-button"
import { FormField } from "./form-field"
import { SearchedChoice } from "./searched-choice"

/** A `heading` leads nowhere. Only an item of a menu can be one. */
export type LinkKind = TargetKind | "address" | "heading"

/** What is chosen for each kind, so that nothing is lost by looking at another. */
export type LinkChoice = {
  kind: LinkKind
  /** By kind: the id, or the address. */
  values: Partial<Record<LinkKind, string>>
}

export function toChoice(link: string): LinkChoice {
  const target = parseTarget(link)
  return target
    ? { kind: target.kind, values: { [target.kind]: target.id } }
    : link === ""
      ? { kind: "page", values: {} }
      : { kind: "address", values: { address: link } }
}

/** The link as it is stored, or `null` when there is none yet, or a wrong one. */
export function linkOf({ kind, values }: LinkChoice): string | null {
  if (kind === "heading") {
    return ""
  }
  const value = values[kind]?.trim() ?? ""
  if (value === "") {
    return null
  }
  return kind === "address" ? parseLink(value) : toLink(kind, value)
}

/** The key of what to say when nothing is chosen yet. */
export const missingKey = (kind: LinkKind): string =>
  `storefrontStudio.editor.linkTarget.missing.${kind === "address" ? kind : kindKey(kind)}`

/** A page, an entry, a product, a collection, a category or a web address for a link. */
export const LinkDrawer = ({
  fieldId,
  current,
  onSave,
  onClose,
}: {
  /** Of the control that gets the focus again. */
  fieldId: string
  current: string
  /** With `""` to take it out. */
  onSave: (link: string) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.editor.linkTarget.${key}`)
  const [choice, setChoice] = useState(() => toChoice(current))
  const [isRefused, setRefused] = useState(false)

  const isEmpty = (choice.values[choice.kind] ?? "").trim() === ""

  const submit = () => {
    const link = linkOf(choice)
    if (link === null) {
      // Without anything, the button says what is missing.
      setRefused(!isEmpty)
    } else {
      onSave(link)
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
            event.currentTarget
              .querySelector<HTMLElement>("[role=combobox]")
              ?.focus()
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          document.getElementById(fieldId)?.focus()
        }}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">
              {text(current === "" ? "choose" : "edit")}
            </Heading>
          </Drawer.Title>
        </Drawer.Header>
        <form
          noValidate
          className="flex flex-1 flex-col overflow-hidden"
          onSubmit={(event) => {
            event.preventDefault()
            // Not the form of the editor, which is around it for React.
            event.stopPropagation()
            submit()
          }}
        >
          <Drawer.Body className="sfs-drawer-body">
            <LinkChoiceFields
              choice={choice}
              isRefused={isRefused}
              onChange={(choice) => {
                setRefused(false)
                setChoice(choice)
              }}
            />
            {choice.kind !== "address" && (
              <Text size="small" leading="compact" className="text-ui-fg-muted">
                {text("follows")}
              </Text>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            {current !== "" && (
              <Button
                type="button"
                size="small"
                variant="transparent"
                className="sfs-remove-link text-ui-fg-error"
                onClick={() => onSave("")}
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
            <ActionButton
              reason={
                isEmpty ? t(missingKey(choice.kind)) : undefined
              }
              onClick={submit}
            >
              {text("save")}
            </ActionButton>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  )
}

/** What kind of thing a link leads to, and which one. */
export const LinkChoiceFields = ({
  choice,
  hasHeading = false,
  isRefused,
  error,
  onChange,
}: {
  choice: LinkChoice
  /** Whether a heading with no link can be chosen too. */
  hasHeading?: boolean
  /** Whether it was saved with an address that cannot be stored. */
  isRefused: boolean
  /** Why the server refused the link that is chosen. */
  error?: ContentError
  onChange: (choice: LinkChoice) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.editor.linkTarget.${key}`)
  const { kind, values } = choice
  const value = values[kind] ?? ""
  const link =
    kind === "address" || kind === "heading" || value === ""
      ? ""
      : toLink(kind, value)
  const { kinds: targets, nameOf } = useLinkKinds()
  const kinds: LinkKind[] = [...targets, "address"]
  if (kind !== "heading" && !kinds.includes(kind)) {
    // A type that the store no longer has, or while the types are not known.
    kinds.unshift(kind)
  }
  if (hasHeading) {
    kinds.push("heading")
  }
  const names = useLinkTargets([link])
  const setValue = (value: string) =>
    onChange({ kind, values: { ...values, [kind]: value } })

  return (
    <>
      <FormField
        label={text("kind")}
        kind="select"
        error={undefined}
        hint={hasHeading ? text("kindHint") : undefined}
      >
        {(control) => (
          <Select
            value={kind}
            onValueChange={(kind) =>
              onChange({ kind: kind as LinkKind, values })
            }
          >
            <Select.Trigger
              {...control}
              className="sfs-input"
              aria-label={text("kind")}
            >
              <Select.Value />
            </Select.Trigger>
            <Select.Content className="sfs-options">
              {kinds.map((kind) => (
                <Select.Item key={kind} value={kind}>
                  {nameOf(kind)}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        )}
      </FormField>
      {kind !== "heading" && (
        <FormField
          // Another control for each kind, so that none keeps an open list.
          key={kind}
          label={nameOf(kind)}
          kind={kind === "address" ? undefined : "collection"}
          error={
            isRefused
              ? { path: "", code: "invalid_link", message: "" }
              : error
          }
          hint={names.problemOf(link) ?? names.find(link)?.url ?? undefined}
        >
          {(control) =>
            kind === "address" ? (
              <Input
                {...control}
                className="sfs-input"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="url"
                placeholder={t("storefrontStudio.editor.link")}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            ) : (
              <SearchedChoice
                {...control}
                label={nameOf(kind)}
                kind={kind}
                value={value}
                name={
                  value === ""
                    ? t(`${choiceTexts(kind)}.choose`)
                    : names.textOf(link)
                }
                isGone={names.find(link)?.status === "unknown"}
                onChange={setValue}
              />
            )
          }
        </FormField>
      )}
    </>
  )
}
