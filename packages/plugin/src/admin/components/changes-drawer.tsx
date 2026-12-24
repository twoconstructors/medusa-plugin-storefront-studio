import { Button, Drawer, Heading, Text } from "@medusajs/ui"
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
import { useBlockName } from "../lib/use-block-name"
import { useErrorText } from "../lib/use-error-text"
import { useFailureText } from "../lib/use-failure-text"
import { Failure } from "./failure"

/**
 * Lists the changes that are not saved, so that their texts can be copied. When
 * someone else saved first, it says who, and loads their version.
 */
export const ChangesDrawer = ({
  state,
  definition,
  blockTypes,
  onLoad,
  onClose,
}: {
  state: DraftState<Entry>
  definition: DefinitionDescription
  blockTypes: DefinitionDescription[]
  onLoad: (newer: LoadedEntry) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const failureText = useFailureText()
  const [focused] = useState(() => document.activeElement)
  /** For a screen reader too, which does not see that a text was copied. */
  const [note, setNote] = useState("")

  const { entry, failure, failed } = state
  const conflict = failure?.reason === "conflict" ? failure : undefined
  /** After a publish, there is nothing that has to be copied first. */
  const conflictText = (name: string | null) => {
    const key =
      failed === "save"
        ? name === null
          ? "noName"
          : "by"
        : name === null
          ? "publishNoName"
          : "publishBy"
    const text = t(`storefrontStudio.editor.conflict.${key}`, { name })
    return failed === "save"
      ? text
      : `${t(`storefrontStudio.editor.failed.${failed}`)} ${text}`
  }
  const load = useMutation({
    mutationFn: (id: string) => loadEntry(id),
    onSuccess: onLoad,
    networkMode: "always",
  })
  const loadFailure = load.error && toFailure(load.error, true)

  const groups = useGroups(changesOf(state, definition, blockTypes), blockTypes)
  /** Two blocks have fields with the same label. */
  const fullName = ({ name, isBlock }: Group, label: string) =>
    isBlock ? `${name} – ${label}` : label
  const texts = groups.flatMap((group) =>
    group.items
      .filter(({ text }) => text)
      .map(({ label, text }) => `${fullName(group, label)}\n${text}`)
  )

  const copy = async (text: string, done: string) => {
    try {
      // Missing without https, and then an error like any other.
      await navigator.clipboard.writeText(text)
      setNote(done)
    } catch {
      setNote(t("storefrontStudio.editor.changes.copyFailed"))
    }
  }

  return (
    <Drawer open onOpenChange={() => !load.isPending && onClose()}>
      <Drawer.Content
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
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading>
              {conflict
                ? t("storefrontStudio.editor.conflict.title")
                : t("storefrontStudio.editor.changes.title")}
            </Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-6 overflow-y-auto">
          <Drawer.Description className="txt-small text-ui-fg-subtle">
            {conflict
              ? conflictText(conflict.savedBy)
              : t("storefrontStudio.editor.changes.text")}
          </Drawer.Description>
          {loadFailure && (
            <Failure>
              {loadFailure.reason === "no_answer"
                ? errorText(load.error)
                : failureText(loadFailure)}
            </Failure>
          )}
          {groups.length === 0 && (
            <Text size="small">{t("storefrontStudio.editor.changes.none")}</Text>
          )}
          {groups.map((group) => (
            <section
              key={group.key}
              className="flex flex-col gap-y-2"
              aria-labelledby={`sfs-changes-${group.key}`}
            >
              <Heading level="h2" id={`sfs-changes-${group.key}`}>
                {group.name}
              </Heading>
              <ul className="bg-ui-bg-component shadow-elevation-card-rest flex flex-col rounded-lg">
                {group.items.map(({ label, text, note }, index) => (
                  <li
                    key={index}
                    className={`flex flex-col gap-y-1 px-4 py-3${index > 0 ? " border-t" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-x-4">
                      <Text size="small" leading="compact" weight="plus">
                        {label}
                      </Text>
                      {text && (
                        <Button
                          type="button"
                          size="small"
                          variant="transparent"
                          aria-label={t(
                            "storefrontStudio.editor.changes.copyOne",
                            { name: fullName(group, label) }
                          )}
                          onClick={() =>
                            copy(
                              text,
                              t("storefrontStudio.editor.changes.copied", {
                                name: fullName(group, label),
                              })
                            )
                          }
                        >
                          {t("storefrontStudio.editor.changes.copy")}
                        </Button>
                      )}
                    </div>
                    <Text
                      size="small"
                      className={
                        text
                          ? "sfs-change-text text-ui-fg-subtle"
                          : "text-ui-fg-muted"
                      }
                    >
                      {text || note}
                    </Text>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </Drawer.Body>
        <Text
          size="small"
          role="status"
          className={note ? "border-t px-6 py-2 text-ui-fg-subtle" : "sr-only"}
        >
          {note}
        </Text>
        <Drawer.Footer>
          {texts.length > 0 && (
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
              {t("storefrontStudio.editor.changes.copyAll")}
            </Button>
          )}
          {conflict && entry && (
            <Button
              type="button"
              size="small"
              isLoading={load.isPending}
              onClick={() => load.mutate(entry.id)}
            >
              {t("storefrontStudio.editor.conflict.load")}
            </Button>
          )}
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

type Group = {
  key: string
  name: string
  isBlock: boolean
  items: { label: string; text?: string; note?: string }[]
}

/** The changes of the page itself, and those of each block. */
function useGroups(
  changes: Change[],
  blockTypes: DefinitionDescription[]
): Group[] {
  const { t } = useTranslation()
  const ofEntry = useDefinitionTexts("content_types")
  const ofBlock = useDefinitionTexts("block_types")
  const nameOf = useBlockName(blockTypes)
  const text = (key: string) => t(`storefrontStudio.editor.changes.${key}`)

  const itemOf = (change: Change): Group["items"][number] => {
    switch (change.kind) {
      case "title":
        return {
          label: t("storefrontStudio.editor.titleField"),
          text: change.text,
          note: text("emptied"),
        }
      case "slug":
        return {
          label: t("storefrontStudio.editor.address"),
          text: change.text,
          note: text("emptied"),
        }
      case "field":
        return {
          label: fieldLabel(change),
          text: change.text,
          note: text("emptied"),
        }
      case "switch":
        return {
          label: fieldLabel(change),
          note: text(change.isOn ? "on" : "off"),
        }
      case "channels":
        return {
          label: t("storefrontStudio.editor.channels.title"),
          note: text("changed"),
        }
      case "order":
        return { label: text("order"), note: text("changed") }
      case "added":
      case "removed":
        return { label: text("block"), note: text(change.kind) }
    }
  }
  const fieldLabel = ({
    block,
    definition,
    field,
  }: Extract<Change, { definition: unknown }>) =>
    (block ? ofBlock : ofEntry).fieldLabelOf(definition.type, field)

  const groups = new Map<string, Group>()
  for (const change of changes) {
    const block = "block" in change ? change.block : undefined
    const key = block?.key ?? "page"
    const group = groups.get(key) ?? {
      key,
      name: block ? nameOf(block).name : text("page"),
      isBlock: block !== undefined,
      items: [],
    }
    group.items.push(itemOf(change))
    groups.set(key, group)
  }
  return [...groups.values()]
}
