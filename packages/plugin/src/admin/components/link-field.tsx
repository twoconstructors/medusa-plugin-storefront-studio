import {
  DocumentText,
  FolderOpen,
  Link,
  PencilSquare,
  ShoppingBag,
  Tag,
} from "@medusajs/icons"
import { Badge, clx, IconButton, Input } from "@medusajs/ui"
import { useState, type ComponentType } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { parseTarget, type TargetKind } from "../../definitions/links"
import { useLinkTargets } from "../lib/link-targets"
import type { ControlProps } from "./form-field"
import { LinkDrawer } from "./link-drawer"
import { NamesAgain } from "./names-failure"

export const TARGET_ICONS: Record<TargetKind, ComponentType> = {
  page: DocumentText,
  product: ShoppingBag,
  collection: Tag,
  category: FolderOpen,
}

/**
 * A link: an address that is typed, or the name of what was chosen in the drawer
 * that the button opens.
 */
export const LinkField = ({
  id,
  "aria-invalid": isInvalid,
  "aria-describedby": describedBy,
  label,
  value,
  error,
  hasTargets = false,
  onChange,
  onPicking,
}: ControlProps & {
  label: string
  value: string
  /** Why its value was refused. */
  error?: ContentError
  /** Whether something can be chosen. Not where only an address makes sense. */
  hasTargets?: boolean
  onChange: (value: string, isTyped: boolean) => void
  /** While the drawer is open, the field has to stay. */
  onPicking?: (isPicking: boolean) => void
}) => {
  const { t } = useTranslation()
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.editor.linkTarget.${key}`, values)
  const [isPicking, setPicking] = useState(false)
  const pick = (isPicking: boolean) => {
    setPicking(isPicking)
    onPicking?.(isPicking)
  }
  /** What was typed last, while the field has the focus. */
  const [typed, setTyped] = useState<string>()
  // Not while it is typed, and never where only an address makes sense.
  const target = hasTargets && typed !== value ? parseTarget(value) : undefined
  const names = useLinkTargets([value], error)
  const problem = names.problemOf(value)
  const isGone = names.find(value)?.status === "unknown"
  const Icon = target && TARGET_ICONS[target.kind]
  const targetId = `${id}-target`

  return (
    <>
      {target && Icon ? (
        <>
          <div
            className="sfs-link-card bg-ui-bg-field shadow-borders-base"
            data-invalid={isInvalid}
          >
            <span aria-hidden className="flex shrink-0 text-ui-fg-muted">
              <Icon />
            </span>
            <span id={targetId} className="sfs-link-target">
              <span
                title={names.textOf(value)}
                className={clx(
                  "sfs-cut txt-compact-small",
                  isGone ? "sfs-error" : "text-ui-fg-base"
                )}
              >
                {names.textOf(value)}
              </span>
              <Badge size="2xsmall" className="shrink-0">
                {text(`kinds.${target.kind}`)}
              </Badge>
            </span>
            <IconButton
              id={id}
              type="button"
              size="small"
              variant="transparent"
              className="shrink-0 text-ui-fg-muted"
              data-control
              aria-label={text("editLabel", { label })}
              aria-describedby={[targetId, describedBy].filter(Boolean).join(" ")}
              onClick={() => pick(true)}
            >
              <PencilSquare />
            </IconButton>
          </div>
          {/* An error says more about it. */}
          {problem && !error && (
            <span className="sfs-hint text-ui-fg-muted">{problem}</span>
          )}
          {names.error && (
            <NamesAgain
              text={text("namesFailed")}
              names={names}
              fieldId={id}
            />
          )}
        </>
      ) : (
        <div className="sfs-link-typed">
          <Input
            id={id}
            aria-invalid={isInvalid}
            aria-describedby={describedBy}
            className="sfs-input"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
            placeholder={t("storefrontStudio.editor.link")}
            value={value}
            onChange={(event) => {
              setTyped(event.target.value)
              onChange(event.target.value, true)
            }}
            onBlur={() => setTyped(undefined)}
          />
          {hasTargets && (
            <IconButton
              type="button"
              size="small"
              variant="transparent"
              className="sfs-link-button shrink-0 text-ui-fg-muted"
              aria-label={text("chooseLabel", { label })}
              onClick={() => pick(true)}
            >
              <Link />
            </IconButton>
          )}
        </div>
      )}
      {isPicking && (
        <LinkDrawer
          fieldId={id}
          current={value}
          onSave={(link) => {
            pick(false)
            if (link !== value) {
              onChange(link, false)
            }
          }}
          onClose={() => pick(false)}
        />
      )}
    </>
  )
}
