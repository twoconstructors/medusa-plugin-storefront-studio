import { Button, Prompt, Text } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { changesOf, type Change } from "../lib/changes"
import { useDefinitionTexts } from "../lib/definitions"
import type { DraftState } from "../lib/draft-store"
import {
  loadEntry,
  toFailure,
  type Entry,
  type LoadedEntry,
} from "../lib/entries"
import { useImageNames } from "../lib/images"
import { useReferenceNames } from "../lib/products"
import type { ReferenceKind } from "../lib/references"
import { useCopy } from "../lib/use-copy"
import { useErrorText } from "../lib/use-error-text"
import { useFailureText } from "../lib/use-failure-text"
import { useFieldName } from "../lib/use-field-name"
import { useReadable } from "../lib/use-readable"
import { useShownText } from "../lib/use-shown-text"
import { Failure } from "./failure"

/**
 * Lists the changes that are not saved, so that their texts can be copied. When
 * someone else saved first, it says who, and loads their version.
 */
export const ChangesDialog = ({
  state,
  definition,
  blockTypes,
  languageName,
  onLoad,
  onClose,
}: {
  state: DraftState<Entry>
  definition: DefinitionDescription
  blockTypes: DefinitionDescription[]
  /** Of a language by its code, also of one that the store does not have. */
  languageName: (code: string) => string
  onLoad: (newer: LoadedEntry) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const failureText = useFailureText()
  const [focused] = useState(() => document.activeElement)
  const { note, copy } = useCopy()

  const { entry, failure, failed } = state
  const conflict = failure?.reason === "conflict" ? failure : undefined
  const name = conflict?.savedBy
  const changes = useNamedChanges(
    state,
    definition,
    blockTypes,
    languageName
  )
  const texts = changes
    .filter(({ text }) => text)
    .map(({ label, text }) => `${label}\n${text}`)

  /** With the name of whoever saved, if there is one. */
  const conflictText = (key: string) =>
    name
      ? t(`storefrontStudio.editor.conflict.${key}`, { name })
      : t(`storefrontStudio.editor.conflict.${key}NoName`)
  const text = !conflict
    ? t("storefrontStudio.editor.changes.text")
    : changes.length > 0
      ? `${t("storefrontStudio.editor.conflict.notSaved", {
          count: changes.length,
        })} ${conflictText("copy")}`
      : // After a publish, there is nothing that has to be copied first.
        `${t(`storefrontStudio.editor.failed.${failed}`)} ${conflictText("publish")}`

  const load = useMutation({
    mutationFn: (id: string) => loadEntry(id),
    onSuccess: onLoad,
    networkMode: "always",
  })
  const loadFailure = load.error && toFailure(load.error, true)

  return (
    <Prompt
      open
      variant="confirmation"
      onOpenChange={() => !load.isPending && onClose()}
    >
      <Prompt.Content
        className="sfs-changes"
        // Not on a button: it opens by itself, while someone is typing.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus()
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const back =
            focused instanceof HTMLElement && focused.isConnected
              ? focused
              : document.querySelector<HTMLElement>(".sfs-editor")
          back?.focus()
        }}
      >
        <div className="sfs-changes-body px-6 pt-6">
          <Prompt.Title>
            {conflict
              ? conflictText("title")
              : t("storefrontStudio.editor.changes.title")}
          </Prompt.Title>
          <Prompt.Description>{text}</Prompt.Description>
          {loadFailure && (
            <Failure>
              {loadFailure.reason === "no_answer"
                ? errorText(load.error)
                : failureText(loadFailure)}
            </Failure>
          )}
          {changes.length > 0 ? (
            <ul className="sfs-changes-list shadow-elevation-card-rest rounded-lg">
              {changes.map(({ label, text, note }, index) => (
                <li
                  key={index}
                  className={`flex items-center gap-x-2${index > 0 ? " border-t" : ""}`}
                >
                  <div className="sfs-change">
                    <span className="sfs-hint text-ui-fg-muted">{label}</span>
                    <Text
                      size="small"
                      leading="compact"
                      className={text ? "sfs-change-text" : undefined}
                    >
                      {text || note}
                    </Text>
                  </div>
                  {text && (
                    <Button
                      type="button"
                      size="small"
                      variant="secondary"
                      className="shrink-0"
                      aria-label={t("storefrontStudio.editor.changes.copyOne", {
                        name: label,
                      })}
                      onClick={() =>
                        copy(
                          text,
                          t("storefrontStudio.editor.changes.copied", {
                            name: label,
                          })
                        )
                      }
                    >
                      {t("storefrontStudio.editor.changes.copy")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            !conflict && (
              <Text size="small" leading="compact">
                {t("storefrontStudio.editor.changes.none")}
              </Text>
            )
          )}
        </div>
        <Prompt.Footer className="sfs-changes-footer">
          <Text
            size="small"
            leading="compact"
            role="status"
            className="sfs-changes-note text-ui-fg-muted"
          >
            {note}
          </Text>
          {/* Without a keyboard, it is the way out when nothing can be loaded. */}
          {(!conflict || loadFailure) && (
            <Button
              type="button"
              size="small"
              variant="secondary"
              onClick={onClose}
            >
              {t("storefrontStudio.dialog.close")}
            </Button>
          )}
          {texts.length > 1 && (
            <Button
              type="button"
              size="small"
              variant="secondary"
              onClick={() =>
                copy(
                  texts.join("\n\n"),
                  t("storefrontStudio.editor.changes.allCopied")
                )
              }
            >
              {t(
                texts.length === 2
                  ? "storefrontStudio.editor.changes.copyBoth"
                  : "storefrontStudio.editor.changes.copyAll"
              )}
            </Button>
          )}
          {conflict && entry && (
            <Button
              type="button"
              size="small"
              isLoading={load.isPending}
              onClick={() => load.mutate(entry.id)}
            >
              {conflictText("load")}
            </Button>
          )}
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  )
}

type NamedChange = {
  /** Such as "Hero, Heading". */
  label: string
  /** What can be copied. */
  text?: string
  /** What is shown without a text. */
  note: string
}

function useNamedChanges(
  state: DraftState<Entry>,
  definition: DefinitionDescription,
  blockTypes: DefinitionDescription[],
  languageName: (code: string) => string
): NamedChange[] {
  const { t } = useTranslation()
  const typeTexts = useDefinitionTexts("content_types")
  const blockTexts = useDefinitionTexts("block_types")
  const { content, stored } = state
  const kept = new Set(content.blocks.map(({ key }) => key))
  const nameOf = useFieldName(blockTypes, [
    ...content.blocks,
    ...stored.blocks.filter(({ key }) => !kept.has(key)),
  ])
  const shownText = useShownText()
  const text = (key: string) => t(`storefrontStudio.editor.changes.${key}`)
  const inLanguage = (label: string, locale: string | undefined) =>
    locale === undefined ? label : `${label} (${languageName(locale)})`

  const changes = changesOf(state, definition, blockTypes)
  const images = useImageNames(
    changes.flatMap((change) =>
      change.kind === "field" && change.field.kind === "image"
        ? [change.text]
        : []
    )
  )

  const idsOf = (kind: ReferenceKind) =>
    changes.flatMap((change) =>
      change.kind === "field" && change.field.kind === kind
        ? (change.ids ?? [])
        : []
    )
  const products = useReferenceNames("products", idsOf("products"))
  const collections = useReferenceNames("collection", idsOf("collection"))

  const readable = useReadable(
    changes.flatMap((change) =>
      change.kind === "leftover" ? [change.value] : []
    )
  )

  /** Of a choice what its form calls it, unless its option is gone. */
  const textOf = (change: Extract<Change, { kind: "field" }>) => {
    const { definition: owner, field, block, ids } = change
    if (ids) {
      const names = field.kind === "products" ? products : collections
      return ids.map(names.textOf).join(", ")
    }
    const option = field.options?.find(({ value }) => value === change.text)
    const { optionLabelOf } = block ? blockTexts : typeTexts
    return option ? optionLabelOf(owner.type, field, option) : change.text
  }

  return changes.map(
    (change: Change): NamedChange => {
      switch (change.kind) {
        case "title":
          return {
            label: inLanguage(nameOf({ name: "title" }).full, change.locale),
            text: change.text,
            note: text("emptied"),
          }
        case "slug":
          return {
            label: inLanguage(nameOf({ name: "slug" }).full, change.locale),
            // As in its field, which takes it back with the slash.
            text: change.text && `/${change.text}`,
            note: text("emptied"),
          }
        case "field":
          return {
            label: inLanguage(nameOf(change).full, change.locale),
            ...(change.field.kind === "image"
              ? {
                  text: change.text && images.textOf(change.text),
                  note: text("removed"),
                }
              : {
                  text: textOf(change),
                  note: text("emptied"),
                }),
          }
        case "confirmed":
        case "kept":
          return {
            label: inLanguage(
              nameOf({ name: "title", ...change }).full,
              change.locale
            ),
            note: text(change.kind),
          }
        case "switch":
          return {
            label: nameOf(change).full,
            note: text(change.isOn ? "on" : "off"),
          }
        case "leftover":
          return {
            label: inLanguage(nameOf(change).full, change.locale),
            text: readable.textOf(change.value),
            note: text("takenOut"),
          }
        case "language":
          return {
            label: inLanguage(
              t("storefrontStudio.editor.languages.title"),
              change.locale
            ),
            note: text(change.isOn ? "on" : "off"),
          }
        case "blockLanguages":
          return {
            label: `${nameOf(change).full}, ${t("storefrontStudio.editor.blocks.languages.name")}`,
            note:
              shownText(change.block) ??
              t("storefrontStudio.editor.blocks.languages.everywhere"),
          }
        case "channels":
          return {
            label: nameOf({ name: "sales_channel_ids" }).full,
            note: text("changed"),
          }
        case "itemOrder":
          return { label: nameOf(change).full, note: text("reordered") }
        case "order":
          return { label: text("order"), note: text("changed") }
        case "added":
        case "removed":
          return { label: nameOf(change).full, note: text(change.kind) }
      }
    }
  )
}
