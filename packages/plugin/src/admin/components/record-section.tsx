import { Button, Container, Heading, Skeleton } from "@medusajs/ui"
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefCallback,
} from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { useContentPermissions } from "../lib/api/content-permissions"
import { labelFromName, useDefinitionTexts } from "../lib/texts/definitions"
import {
  recordTexts,
  useRecordOnItsPage,
  type DescribedRecord,
} from "../lib/api/described-records"
import { useDefinitions } from "../lib/api/entries"
import { useUserId } from "../lib/api/images"
import { useLanguages } from "../lib/api/languages"
import type { DescriptionInList } from "../lib/api/product-descriptions"
import { takeReturnedFocus } from "../lib/return-focus"
import {
  editorPath,
  medusaRecordPath,
  openedFromState,
} from "../lib/sections"
import { textStartOf } from "../lib/draft/text-start"
import { useEditedAt, useWordList } from "../lib/texts/use-edited-at"
import { isRefusal, useErrorText } from "../lib/texts/use-error-text"
import { usePageTitle } from "../lib/texts/use-page-title"
import { useWriteFor } from "../lib/api/use-write-for"
import { ActionButton } from "./action-button"
import { Notice } from "./notice"
import { RecordActions, type RecordDialog } from "./record-actions"
import { recordDialogs } from "./record-dialogs"
import { focusRowMenu } from "./row-menu"
import { EntryStatus } from "./status-mark"
import { StudioStyles } from "./studio-styles"
import { TranslationsMark } from "./translations-mark"

/** What Medusa's page knows of its record, and keeps new by itself. */
type PageRecord = Pick<DescribedRecord, "kind" | "id" | "title"> & {
  /** Medusa's plain one. Missing for a collection, which has none. */
  description?: string | null
}

/**
 * The plugin's section on Medusa's own page of a product, a collection or a category:
 * how the entry is that describes it, and the way to the editor.
 */
export const RecordSection = ({ record }: { record: PageRecord }) =>
  // Whose role may not read content has nothing to see here.
  useContentPermissions().missing("read") ? null : <Section record={record} />

const Section = ({ record }: { record: PageRecord }) => {
  const { t } = useTranslation()
  const headingId = useId()
  const texts = recordTexts(record.kind)
  const known = useRecordOnItsPage(record.kind, record.id)
  const entry = known.record?.entry
  const { actionRef, focusAction, focusNow } = useActionFocus(
    medusaRecordPath(record)
  )
  /** Here, because the menu that opens it is gone before a delete is done. */
  const [open, setOpen] = useState<{
    dialog: RecordDialog
    entry: DescriptionInList
  }>()
  const Dialog = open && recordDialogs[open.dialog]

  const isProduct = record.kind === "product"
  const writeButton = (
    <WriteButton ref={actionRef} record={record} onWrite={focusAction} />
  )
  const isForbidden = isRefusal(known.error) && known.error.status === 403
  const content = () => {
    if (known.record) {
      return entry ? (
        <Description entry={entry} />
      ) : (
        <Quiet action={!isProduct && writeButton}>
          {t(
            `${texts}.section.${
              record.description?.trim() ? "none" : "noneAtAll"
            }`
          )}
        </Quiet>
      )
    }
    if (known.record === null) {
      return <Quiet>{t(`${texts}.section.gone`)}</Quiet>
    }
    if (isForbidden) {
      return <Quiet>{t(`${texts}.forbidden`)}</Quiet>
    }
    return known.error ? (
      <LoadFailed
        ref={actionRef}
        texts={texts}
        error={known.error}
        isLoading={known.isFetching}
        onRetry={() => {
          // The button goes when it worked.
          focusAction()
          known.refetch()
        }}
      />
    ) : (
      <Loading texts={texts} />
    )
  }

  return (
    <>
      <StudioStyles />
      <Container className="p-0">
        <section aria-labelledby={headingId}>
          <div className="sfs-record-section-header">
            <Heading id={headingId} level="h2">
              {t(`${texts}.section.title`)}
            </Heading>
            {known.record && (entry || isProduct) && (
              <div className="sfs-record-section-actions">
                {entry ? (
                  <>
                    <EntryStatus entry={entry} />
                    <EditLink ref={actionRef} texts={texts} entry={entry} />
                    {!isProduct && (
                      <RecordActions
                        record={record}
                        entry={entry}
                        onOpen={(dialog) => setOpen({ dialog, entry })}
                      />
                    )}
                  </>
                ) : (
                  isProduct && writeButton
                )}
              </div>
            )}
          </div>
          {content()}
        </section>
      </Container>
      {Dialog && (
        <Dialog
          record={{ ...record, hidden: known.record?.hidden }}
          entry={open.entry}
          onClose={() => setOpen(undefined)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (!focusRowMenu(record.id)) {
              focusNow()
            }
          }}
        />
      )}
    </>
  )
}

/**
 * Gives the focus to the section's action after the editor led back here, and after
 * an action that took itself away. Not when the user has gone on to something else.
 */
function useActionFocus(path: string) {
  const action = useRef<HTMLElement>(null)
  const isAwaited = useRef(false)
  // After each render, because the action comes when the description is loaded.
  useEffect(() => {
    if (takeReturnedFocus(path)) {
      isAwaited.current = true
    }
    if (
      isAwaited.current &&
      action.current &&
      !action.current.matches(":disabled")
    ) {
      isAwaited.current = false
      if (document.activeElement === document.body) {
        action.current.focus()
      }
    }
  })
  const actionRef: RefCallback<HTMLElement> = (element) => {
    action.current = element
  }
  return {
    actionRef,
    focusAction: () => {
      isAwaited.current = true
    },
    focusNow: () => action.current?.focus(),
  }
}

const EditLink = ({
  ref,
  texts,
  entry,
}: {
  ref: RefCallback<HTMLElement>
  /** The key above those about the kind of record. */
  texts: string
  entry: DescriptionInList
}) => {
  const { t } = useTranslation()
  const location = useLocation()
  return (
    <Button asChild size="small" variant="secondary">
      <Link
        ref={ref}
        to={editorPath(entry)}
        state={openedFromState(location)}
        aria-label={t(`${texts}.section.edit`)}
      >
        {t("storefrontStudio.products.actions.edit")}
      </Link>
    </Button>
  )
}

const WriteButton = ({
  ref,
  record: { kind, id, title },
  onWrite,
}: {
  ref: RefCallback<HTMLElement>
  record: PageRecord
  onWrite: () => void
}) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { write, isWriting } = useWriteFor(
    kind,
    { id, title: usePageTitle()(title) },
    medusaRecordPath({ kind, id }),
    (entry, location) =>
      void navigate(editorPath(entry), { state: openedFromState(location) })
  )
  const { reasonNotTo } = useContentPermissions()
  return (
    <ActionButton
      ref={ref}
      variant="secondary"
      reason={reasonNotTo("create", "update")}
      isLoading={isWriting}
      onClick={() => {
        // It is disabled meanwhile, and so loses the focus.
        onWrite()
        write()
      }}
    >
      {t(`${recordTexts(kind)}.actions.write`)}
    </ActionButton>
  )
}

const Description = ({ entry }: { entry: DescriptionInList }) => {
  const { t } = useTranslation()
  const languages = useLanguages().data?.languages
  const { draft, translation_status } = entry
  const start = textStartOf(draft.fields.description ?? "")

  return (
    <>
      {start.length > 0 ? (
        <div className="sfs-record-section-text">
          <p className="sfs-text-start">
            {start.map(({ text, isBold }, index) =>
              isBold ? <strong key={index}>{text}</strong> : text
            )}
          </p>
        </div>
      ) : (
        <Quiet>{t("storefrontStudio.products.section.noText")}</Quiet>
      )}
      <dl>
        <Row label={t("storefrontStudio.products.section.blocks")}>
          <BlockNames types={draft.block_types} />
        </Row>
        {translation_status.length > 0 && (
          <Row label={t("storefrontStudio.products.columns.translations")}>
            <TranslationsMark
              status={translation_status}
              languages={languages}
              isInColumn
            />
          </Row>
        )}
        <Row label={t("storefrontStudio.products.columns.edited")}>
          <Edited draft={draft} />
        </Row>
      </dl>
    </>
  )
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="sfs-record-section-row">
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
)

/** Each kind of block once, in the order of the description. */
const BlockNames = ({ types }: { types: string[] }) => {
  const { t } = useTranslation()
  const { data, isPending } = useDefinitions()
  const { labelOf } = useDefinitionTexts("block_types")
  const wordList = useWordList()

  if (types.length === 0) {
    return t("storefrontStudio.products.section.noBlocks")
  }
  if (isPending) {
    return <Skeleton className="sfs-record-section-word" />
  }
  const names = [...new Set(types)].map((type) => {
    const definition = data?.block_types.find((block) => block.type === type)
    const name = definition ? labelOf(definition) : labelFromName(type)
    const number = types.filter((other) => other === type).length
    return number === 1
      ? name
      : t("storefrontStudio.products.section.several", { name, number })
  })
  return wordList(names)
}

const Edited = ({
  draft: { saved_at, saved_by },
}: {
  draft: DescriptionInList["draft"]
}) => {
  const { t } = useTranslation()
  const { data: userId, isPending } = useUserId()
  const date = useEditedAt()(new Date(saved_at))
  // Or it would say a name first, and then "you".
  if (isPending || saved_by === null) {
    return date
  }
  return saved_by.id === userId
    ? t("storefrontStudio.products.section.editedByYou", { date })
    : t("storefrontStudio.products.section.editedBy", {
        date,
        name: saved_by.name,
      })
}

const Quiet = ({
  action,
  children,
}: {
  /** What can be done about it, where the column is too narrow to have it above. */
  action?: ReactNode
  children: ReactNode
}) => (
  <div className="sfs-record-section-text">
    <p>{children}</p>
    {action && <div className="flex pt-2">{action}</div>}
  </div>
)

const Loading = ({ texts }: { texts: string }) => {
  const { t } = useTranslation()
  return (
    <div role="status" className="sfs-record-section-text">
      <span className="sr-only">
        {t(`${texts}.section.loading`)}
      </span>
      <Skeleton className="sfs-record-section-line" />
      <Skeleton className="sfs-record-section-line" />
    </div>
  )
}

const LoadFailed = ({
  ref,
  texts,
  error,
  isLoading,
  onRetry,
}: {
  ref: RefCallback<HTMLElement>
  texts: string
  error: unknown
  isLoading: boolean
  onRetry: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  return (
    <div className="sfs-record-section-text">
      <Notice role="alert" className="sfs-record-section-notice">
        <div className="flex flex-col items-start gap-y-2">
          <p>
            {t(`${texts}.section.failed`)} {errorText(error)}
          </p>
          <Button
            ref={ref}
            type="button"
            size="small"
            variant="secondary"
            isLoading={isLoading}
            onClick={onRetry}
          >
            {t("storefrontStudio.list.tryAgain")}
          </Button>
        </div>
      </Notice>
    </div>
  )
}
