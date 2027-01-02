import { Button, Prompt, Text } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { changesOf } from "../lib/draft/changes"
import type { DraftState } from "../lib/draft/draft-store"
import { DRAFT_FORM } from "../lib/draft/edited-type"
import {
  loadEntry,
  toFailure,
  type Entry,
  type LoadedEntry,
} from "../lib/api/entries"
import { useCopy } from "../lib/hooks/use-copy"
import { useErrorText } from "../lib/texts/use-error-text"
import { useFailureText } from "../lib/texts/use-failure-text"
import { useNamedChanges } from "../lib/texts/use-named-changes"
import { Failure } from "./failure"
import { useTypeTexts } from "../lib/texts/type-texts"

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
  const about = useTypeTexts()
  const errorText = useErrorText()
  const failureText = useFailureText()
  const [focused] = useState(() => document.activeElement)
  const { note, copy } = useCopy()

  const { entry, failure, failed } = state
  const conflict = failure?.reason === "conflict" ? failure : undefined
  const name = conflict?.savedBy
  const changes = useNamedChanges(
    changesOf(state, definition, blockTypes),
    state,
    blockTypes,
    languageName
  )
  const texts = changes
    .filter(({ text }) => text)
    .map(({ label, text }) => `${label}\n${text}`)

  /** With the name of whoever saved, if there is one. */
  const conflictText = (key: string) =>
    name
      ? t(`storefrontStudio.editor.conflict.${key}`, { name, ...about })
      : t(`storefrontStudio.editor.conflict.${key}NoName`, about)
  const text = !conflict
    ? t("storefrontStudio.editor.changes.text")
    : changes.length > 0
      ? `${t("storefrontStudio.editor.conflict.notSaved", {
          count: changes.length,
        })} ${conflictText("copy")}`
      : // After a publish or a restore, there is nothing that has to be copied first.
        `${t(`storefrontStudio.editor.failed.${failed}`, about)} ${conflictText(failed === "restore" ? "restore" : "publish")}`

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
              : document.querySelector<HTMLElement>(DRAFT_FORM)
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
                        void copy(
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
                void copy(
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
