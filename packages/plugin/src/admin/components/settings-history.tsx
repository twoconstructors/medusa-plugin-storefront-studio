import { clx, Drawer, Heading, Skeleton, Text } from "@medusajs/ui"
import { useEffect, useId, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { withoutReplaces } from "../../definitions/replaces"
import { changesOf } from "../lib/draft/changes"
import type { EditedContent } from "../lib/draft/draft-parts"
import { contentBeside } from "../lib/draft/draft-store"
import { useVersion } from "../lib/api/entries"
import { useNamedChanges } from "../lib/texts/use-named-changes"
import type { DraftEditor } from "./draft-editor"
import { History, LoadFailed, type ChosenVersion } from "./history"
import { hideLiveMessage } from "./live-message"
import { RestoreButton, type useRestore } from "./restore"

/** What opens it, and has the focus again afterwards. */
export const HISTORY_BUTTON_ID = "sfs-history"

/**
 * The versions of the settings or of a menu, over their form. They have no preview, so the one that
 * is chosen says in words what is different in it.
 */
export const SettingsHistory = ({
  editor,
  restore,
  languageName,
  focusAfter = () => document.getElementById(HISTORY_BUTTON_ID)?.focus(),
  onClose,
}: {
  editor: DraftEditor
  restore: ReturnType<typeof useRestore>
  languageName: (code: string) => string
  /** Gives the focus back to what opened it. */
  focusAfter?: () => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState<ChosenVersion>()
  /** The question before a restore takes the drawer's place, and gives it back. */
  const hidden = restore.isAsking ? "sfs-out-of-sight" : undefined
  // Of the last publish. It would lie on the button.
  useEffect(hideLiveMessage, [])

  return (
    <Drawer open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Drawer.Content
        className={clx("sfs-side-drawer sfs-settings-history", hidden)}
        overlayProps={{ className: hidden }}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          // Unless the form says why nothing was restored.
          if (!document.activeElement?.closest(".sfs-problems")) {
            focusAfter()
          }
        }}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{t("storefrontStudio.editor.tabs.history")}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="sfs-drawer-body">
          <History
            entry={editor.state.entry}
            chosen={chosen}
            onChoose={setChosen}
            details={
              chosen && (
                <Differences
                  editor={editor}
                  number={chosen.number}
                  languageName={languageName}
                />
              )
            }
          />
        </Drawer.Body>
        {chosen && (
          <Drawer.Footer>
            <RestoreButton restore={restore} version={chosen} />
          </Drawer.Footer>
        )}
      </Drawer.Content>
    </Drawer>
  )
}

/** What the draft would have after a restore, wherever it has something else now. */
const Differences = ({
  editor,
  number,
  languageName,
}: {
  editor: DraftEditor
  /** Of the version. */
  number: number
  languageName: (code: string) => string
}) => {
  const { t } = useTranslation()
  const id = useId()
  const { entry, content } = editor.state
  const { data, error, isFetching, refetch } = useVersion(entry?.id, number)
  // The keys of the links stay as they are while this is open.
  const contents = useMemo(
    () =>
      data && {
        content: contentBeside(withoutReplaces(data), content),
        stored: content,
      },
    [data, content]
  )

  return (
    <section aria-labelledby={id} className="sfs-version-changes">
      <h3 id={id} className="txt-compact-small-plus">
        {t("storefrontStudio.settings.history.changes")}
      </h3>
      {contents ? (
        <ChangedTexts
          editor={editor}
          contents={contents}
          languageName={languageName}
        />
      ) : error ? (
        <LoadFailed
          text={t("storefrontStudio.settings.history.failed")}
          error={error}
          isLoading={isFetching}
          onRetry={() => void refetch()}
        />
      ) : (
        <div role="status">
          <span className="sr-only">
            {t("storefrontStudio.settings.history.loading")}
          </span>
          <Skeleton style={{ height: 52 }} />
        </div>
      )}
    </section>
  )
}

const ChangedTexts = ({
  editor: { definition, blockTypes },
  contents,
  languageName,
}: {
  editor: DraftEditor
  contents: { content: EditedContent; stored: EditedContent }
  languageName: (code: string) => string
}) => {
  const { t } = useTranslation()
  const changes = useNamedChanges(
    changesOf(contents, definition, blockTypes),
    contents,
    blockTypes,
    languageName
  )
  return changes.length > 0 ? (
    <ul className="sfs-changes-list shadow-elevation-card-rest rounded-lg">
      {changes.map(({ label, text, note }, index) => (
        <li key={index} className={index > 0 ? "border-t" : undefined}>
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
        </li>
      ))}
    </ul>
  ) : (
    <Text size="small" leading="compact" className="text-ui-fg-subtle">
      {t("storefrontStudio.settings.history.nothing")}
    </Text>
  )
}
