import { ArrowDownTray, DocumentText, Trash } from "@medusajs/icons"
import {
  Button,
  Drawer,
  Heading,
  IconButton,
  Skeleton,
  Text,
  toast,
} from "@medusajs/ui"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useContentPermissions } from "../lib/api/content-permissions"
import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import {
  checkRedirectFile,
  importRedirects,
  type CheckedFile,
  type ImportSummary,
  type LeftOut,
} from "../lib/api/redirects"
import { IMPORT } from "../lib/sections"
import { isMissing, isRefusal } from "../lib/api/errors"
import { useErrorText } from "../lib/texts/use-error-text"
import { ActionButton } from "./action-button"
import { Failure } from "./failure"
import { DropButton, useFileDrop } from "./file-drop"
import { useBackToRedirects } from "./redirect-drawer"
import { focusRedirectList } from "./redirect-list"

const text = "storefrontStudio.redirects.file"

/** The most lines that are listed. A file can have thousands that are wrong. */
const MAX_LISTED = 100

/** Redirects from a file: what it would do first, and then the import. */
export const RedirectImportDrawer = () => {
  const { t } = useTranslation()
  const close = useBackToRedirects()
  const { file, checked, step, failure, choose, remove, start } =
    useImport(close)
  const isImporting = step === "importing"
  const dropButton = useRef<HTMLButtonElement>(null)
  // Anywhere in the drawer, also in the place of a file that was corrected.
  const drop = useFileDrop(
    ([chosen]) => chosen && !isImporting && choose(chosen.file),
    { accept: ".csv,text/csv", isSingle: true }
  )

  const nothingToDo =
    checked && checked.summary.created + checked.summary.updated === 0
  // It also changes redirects that are there.
  const reason =
    useContentPermissions().reasonNotTo("create", "update") ??
    (!checked
      ? t(`${text}.needsFile`)
      : nothingToDo
        ? t(`${text}.nothing`)
        : undefined)

  return (
    <Drawer open onOpenChange={() => !isImporting && close()}>
      <Drawer.Content
        className="sfs-side-drawer"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          focusRedirectList(IMPORT)
        }}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{t(`${text}.title`)}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="sfs-drawer-body" {...drop.target}>
          {drop.input}
          {failure && <Failure key={failure.at}>{failure.text}</Failure>}
          <Part title={t(`${text}.upload`)} text={t(`${text}.text`)}>
            {file ? (
              <FileCard
                name={file.name}
                text={
                  checked
                    ? t(`${text}.lines`, { count: linesOf(checked.summary) })
                    : t(`${text}.checking`, { name: file.name })
                }
                isLoading={step === "checking"}
              >
                <IconButton
                  type="button"
                  size="small"
                  variant="transparent"
                  aria-label={t(`${text}.remove`, { name: file.name })}
                  disabled={isImporting}
                  onClick={() => {
                    remove()
                    // The place for a file is back only after this.
                    requestAnimationFrame(() => dropButton.current?.focus())
                  }}
                >
                  <Trash />
                </IconButton>
              </FileCard>
            ) : (
              <DropButton
                ref={dropButton}
                texts={`${text}.drop`}
                isOver={drop.isOver}
                onClick={drop.choose}
              />
            )}
          </Part>
          {checked ? (
            <Summary summary={checked.summary} />
          ) : (
            step === "checking" && <Skeleton style={{ height: 72 }} />
          )}
          <Part title={t(`${text}.help`)} text={t(`${text}.helpText`)}>
            <FileCard
              name={t(`${text}.template`)}
              text={t(`${text}.templateText`)}
            >
              <Template />
            </FileCard>
          </Part>
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            type="button"
            size="small"
            variant="secondary"
            disabled={isImporting}
            onClick={close}
          >
            {t("storefrontStudio.dialog.cancel")}
          </Button>
          <ActionButton
            reason={step === undefined ? reason : undefined}
            isBusy={step !== undefined}
            isLoading={isImporting}
            onClick={start}
          >
            {t(`${text}.import`)}
          </ActionButton>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

const linesOf = ({ created, updated, unchanged, left_out }: ImportSummary) =>
  created + updated + unchanged + left_out.length

function useImport(onDone: () => void) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const refresh = useRefresh(touched.redirects)
  const [file, setFile] = useState<File>()
  const [checked, setChecked] = useState<CheckedFile>()
  const [step, setStep] = useState<"checking" | "importing">()
  const [failure, setFailure] = useState<{ text: string; at: number }>()
  const running = useRef<AbortController>(undefined)
  const isHere = useRef(true)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
      running.current?.abort()
    }
  }, [])

  const fail = (text: string) => setFailure({ text, at: Date.now() })
  const check = (file: File) => {
    running.current?.abort()
    const { signal } = (running.current = new AbortController())
    return { signal, answer: checkRedirectFile(file, signal) }
  }

  const choose = async (file: File) => {
    setFile(file)
    setChecked(undefined)
    setFailure(undefined)
    setStep("checking")
    const { signal, answer } = check(file)
    try {
      const checked = await answer
      if (!signal.aborted) {
        setChecked(checked)
        setStep(undefined)
      }
    } catch (error) {
      if (!signal.aborted) {
        // The same one can be chosen again.
        setFile(undefined)
        setStep(undefined)
        fail(errorText(error))
      }
    }
  }

  const start = async () => {
    if (!file || !checked) {
      return
    }
    const done = ({ created, updated, left_out }: ImportSummary) => {
      toast.success(t(`${text}.done`, { created, updated }), {
        // Something can have changed since the numbers were shown.
        description:
          left_out.length > checked.summary.left_out.length
            ? t(`${text}.leftOutSince`, {
                count: left_out.length - checked.summary.left_out.length,
              })
            : undefined,
      })
      // Someone can have gone back while it went on.
      if (isHere.current) {
        onDone()
      }
    }
    setFailure(undefined)
    setStep("importing")
    try {
      done(await importRedirects(checked))
    } catch (error) {
      if (!isHere.current) {
        toast.error(t(`${text}.title`), { description: errorText(error) })
        return
      }
      // Nobody knows what was done. The file says it, and a new import needs it anyway.
      const { answer } = check(file)
      const next = await answer.catch(() => undefined)
      const isDone =
        next && next.summary.created + next.summary.updated === 0
      // It is missing once it was done, such as when its answer and the one after were lost.
      if (isDone && (isMissing(error) || !isRefusal(error))) {
        done(checked.summary)
        return
      }
      if (next) {
        setChecked(next)
      }
      fail(
        isMissing(error)
          ? t(`${text}.expired`)
          : isRefusal(error) || !next
            ? errorText(error)
            : t(`${text}.failed`)
      )
    } finally {
      setStep(undefined)
      void refresh()
    }
  }

  return {
    file,
    checked,
    step,
    failure,
    choose: (file: File) => void choose(file),
    remove: () => {
      running.current?.abort()
      setFile(undefined)
      setChecked(undefined)
      setFailure(undefined)
      setStep(undefined)
    },
    start: () => void start(),
  }
}

const Part = ({
  title,
  text,
  children,
}: {
  title: string
  text?: string
  children: ReactNode
}) => (
  <section className="sfs-import-part">
    <h3 className="txt-compact-small-plus text-ui-fg-base">{title}</h3>
    {text && (
      <Text size="small" className="text-ui-fg-muted">
        {text}
      </Text>
    )}
    {children}
  </section>
)

/** A file, and the one thing that can be done with it. */
const FileCard = ({
  name,
  text,
  isLoading = false,
  children,
}: {
  name: string
  text: string
  isLoading?: boolean
  children: ReactNode
}) => (
  <div className="sfs-info-card bg-ui-bg-base shadow-elevation-card-rest rounded-lg">
    <span aria-hidden className="flex shrink-0 text-ui-fg-muted">
      <DocumentText />
    </span>
    <div className="sfs-info-text">
      <span className="txt-compact-small-plus text-ui-fg-base">{name}</span>
      <span
        role={isLoading ? "status" : undefined}
        className="sfs-hint text-ui-fg-muted"
      >
        {text}
      </span>
    </div>
    {children}
  </div>
)

const Summary = ({ summary }: { summary: ImportSummary }) => {
  const { t } = useTranslation()
  const { created, updated, unchanged, left_out } = summary
  const numbers = [
    { key: "created", value: created },
    { key: "updated", value: updated },
    { key: "leftOut", value: left_out.length },
  ]
  return (
    <>
      <div className="sfs-import-part" role="status">
        <dl className="sfs-import-numbers bg-ui-bg-subtle shadow-elevation-card-rest rounded-lg">
          {numbers.map(({ key, value }) => (
            <div key={key}>
              <dt className="txt-compact-small text-ui-fg-muted">
                {t(`${text}.${key}`)}
              </dt>
              <dd className="text-ui-fg-base font-medium">
                {value.toLocaleString()}
              </dd>
            </div>
          ))}
        </dl>
        {unchanged > 0 && (
          <span className="sfs-hint text-ui-fg-muted">
            {t(`${text}.unchanged`, { count: unchanged })}
          </span>
        )}
      </div>
      {left_out.length > 0 && <LeftOutLines lines={left_out} />}
    </>
  )
}

const LeftOutLines = ({ lines }: { lines: LeftOut[] }) => {
  const { t } = useTranslation()
  const more = lines.length - MAX_LISTED
  return (
    <Part title={t(`${text}.leftOut`)}>
      <ul className="sfs-left-out bg-ui-bg-base shadow-elevation-card-rest rounded-lg">
        {lines.slice(0, MAX_LISTED).map(({ line, path, code, with_line }) => (
          <li key={line}>
            <span className="txt-compact-xsmall-plus text-ui-fg-muted">
              {t(`${text}.line`, { line })}
            </span>
            <div className="sfs-info-text">
              <span className="txt-compact-small-plus text-ui-fg-base">
                {path || t(`${text}.noAddress`)}
              </span>
              <span className="sfs-hint text-ui-fg-muted">
                {t(`${text}.reasons.${code}`, {
                  line: with_line,
                  context:
                    code === "circle" && with_line !== null ? "line" : undefined,
                })}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <span className="sfs-hint text-ui-fg-muted">
        {more > 0 && `${t(`${text}.more`, { count: more })} `}
        {t(`${text}.again`)}
      </span>
    </Part>
  )
}

/** A file to start from, with the names of the columns and a line for each case. */
const Template = () => {
  const { t } = useTranslation()
  const rows = [
    [
      t("storefrontStudio.redirects.columns.address"),
      t("storefrontStudio.redirects.columns.target"),
      t("storefrontStudio.redirects.form.channel"),
    ],
    ["/shop/towel.html?id=12", "/products/bath-towel", ""],
    ["/old-gift-card", "https://example.com/gift-cards", ""],
  ]
  const content = rows
    .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
    .join("\r\n")
  const name = t(`${text}.template`)
  return (
    <IconButton size="small" variant="transparent" asChild>
      <a
        // With the mark that makes Excel read it as UTF-8.
        href={`data:text/csv;charset=utf-8,${encodeURIComponent(`\ufeff${content}\r\n`)}`}
        download={name}
        aria-label={t(`${text}.download`, { name })}
      >
        <ArrowDownTray />
      </a>
    </IconButton>
  )
}
