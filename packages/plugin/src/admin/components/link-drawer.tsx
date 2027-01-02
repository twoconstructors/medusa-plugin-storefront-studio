import { Button, Drawer, Heading, Input, Select } from "@medusajs/ui"
import { Fragment, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { parseLink, parseTarget, type TargetKind } from "../../definitions/links"
import { kindKey, linkIconOf, useLinkKinds } from "../lib/link-kinds"
import { toLink, useLinkTargets } from "../lib/api/link-targets"
import { useTextsOf } from "../lib/texts/type-texts"
import { ActionButton } from "./action-button"
import { FormField } from "./form-field"
import { SearchedChoice } from "./searched-choice"
import { TargetList } from "./target-list"
import { Tip } from "./tip"

/** Also `address` and `heading`, which leads nowhere. Only an item of a menu can be one. */
export type LinkKind = TargetKind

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
  const textsOf = useTextsOf()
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
              <Follows kind={choice.kind} />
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
                isEmpty
                  ? t(missingKey(choice.kind), textsOf(choice.kind))
                  : undefined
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

/** That a link stays right by itself, and what else there is to know of it. */
export const Follows = ({
  kind,
  children,
}: {
  kind: LinkKind
  children?: string
}) => {
  const { t } = useTranslation()
  const textsOf = useTextsOf()
  return (
    <Tip>
      {t(
        `storefrontStudio.editor.linkTarget.follows.${kindKey(kind)}`,
        textsOf(kind)
      )}{" "}
      {children}
    </Tip>
  )
}

/** In the list: of the storefront, of Medusa, of the store and elsewhere. */
const GROUPS: LinkKind[][] = [
  ["page", "post", "post_category"],
  ["product", "collection", "category"],
  ["heading"],
]
const groupOf = (kind: LinkKind): number => {
  const group = GROUPS.findIndex((kinds) => kinds.includes(kind))
  return group === -1 ? 1.5 : group
}

/** What kind of thing a link leads to, and which one. */
export const LinkChoiceFields = ({
  label,
  choice,
  hasHeading = false,
  isCompact = false,
  isDisabled = false,
  isRefused,
  error,
  warning,
  onChange,
}: {
  /** In place of "Links to". */
  label?: string
  choice: LinkChoice
  /** Whether what it can be stays out of sight until it is asked for. */
  isCompact?: boolean
  isDisabled?: boolean
  /** Whether a heading with no link can be chosen too. */
  hasHeading?: boolean
  /** Whether it was saved with an address that cannot be stored. */
  isRefused: boolean
  /** Why the server refused the link that is chosen. */
  error?: ContentError | string
  /** What to know of what is chosen, which can be saved all the same. */
  warning?: ReactNode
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
        label={label ?? text("kind")}
        kind="select"
        error={undefined}
      >
        {(control) => (
          <Select
            value={kind}
            disabled={isDisabled}
            onValueChange={(kind) =>
              onChange({ kind, values })
            }
          >
            <Select.Trigger
              {...control}
              className="sfs-input"
              aria-label={label ?? text("kind")}
            >
              <Select.Value />
            </Select.Trigger>
            <Select.Content className="sfs-options">
              {kinds.map((kind, index) => {
                const before = kinds[index - 1]
                const Icon = linkIconOf(kind)
                return (
                  <Fragment key={kind}>
                    {before !== undefined &&
                      groupOf(before) !== groupOf(kind) && (
                        <Select.Separator />
                      )}
                    <Select.Item value={kind}>
                      <span className="sfs-kind">
                        <span aria-hidden className="text-ui-fg-muted">
                          <Icon />
                        </span>
                        {nameOf(kind)}
                      </span>
                    </Select.Item>
                  </Fragment>
                )
              })}
            </Select.Content>
          </Select>
        )}
      </FormField>
      {kind !== "heading" && (
        <FormField
          // Another control for each kind, so that none keeps an open list.
          key={kind}
          label={nameOf(kind)}
          // The list says it where it is always there.
          hint={isCompact ? names.problemOf(link) : undefined}
          warning={warning}
          error={
            isRefused
              ? { path: "", code: "invalid_link", message: "" }
              : error
          }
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
                disabled={isDisabled}
                placeholder={t("storefrontStudio.editor.link")}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            ) : isCompact ? (
              <SearchedChoice
                {...control}
                label={nameOf(kind)}
                kind={kind}
                value={value}
                name={value === "" ? text("nothing") : names.textOf(link)}
                isDisabled={isDisabled}
                isGone={names.find(link)?.status === "unknown"}
                onChange={setValue}
              />
            ) : (
              <TargetList
                {...control}
                label={nameOf(kind)}
                kind={kind}
                value={value}
                names={names}
                onChange={setValue}
              />
            )
          }
        </FormField>
      )}
    </>
  )
}
