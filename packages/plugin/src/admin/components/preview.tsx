import {
  ArrowPath,
  ArrowUpRightOnBox,
  ComputerDesktop,
  ExclamationCircle,
  EyeSlash,
  Phone,
  Spinner,
  Tablet,
} from "@medusajs/icons"
import { Button, IconButton, Text, toast, Tooltip } from "@medusajs/ui"
import type { UseQueryResult } from "@tanstack/react-query"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import { isRecordKind } from "../../definitions/records"
import { useTypeTexts } from "../lib/texts/type-texts"
import { createLimit } from "../lib/create-limit"
import {
  recordTexts,
  type DescribedRecord,
  type EditedRecord,
} from "../lib/api/described-records"
import {
  createPreviewToken,
  type Entry,
  type PublishedVersion,
} from "../lib/api/entries"
import { keepToken } from "../lib/api/keep-token"
import {
  pageAddress,
  previewAddress,
  recordAddress,
  type Storefront,
} from "../lib/storefronts"
import { useErrorText } from "../lib/texts/use-error-text"
import { useIsHomepageOf, type ShownStorefronts } from "../lib/api/use-storefronts"
import { PreviewSetupDrawer } from "./preview-setup-drawer"
import { StorefrontSelect } from "./storefront-select"
import { isRecord } from "../../definitions/is-record"

/** Marks the messages between the editor and a preview page (0009). */
const SOURCE = "storefront-studio"

/** How long a preview page has to say that it listens, in milliseconds. */
const READY_WITHIN = 10_000

/**
 * How often in a minute a page's `ready` is answered with what it missed. One
 * that wrongly reloads for each message would otherwise do so without end.
 */
const MOST_ANSWERS = 3

const WIDTHS = [
  { name: "desktop", icon: <ComputerDesktop /> },
  { name: "tablet", icon: <Tablet /> },
  { name: "phone", icon: <Phone /> },
]

/** What the preview shows of an entry: its draft, or one published version. */
type Shown = {
  entry: Entry
  /** Missing for the draft. */
  number?: number
  slug: string
  /**
   * The page of a record always has something, whatever describes it has. So has an
   * entry with fields of its own beside its blocks.
   */
  hasContent: boolean
}

/**
 * What stands in place of the preview when no storefront shows the entry. A page has
 * its sales channels here, but those of a product are in Medusa.
 */
function useNotShown(edited: EditedRecord | undefined, isVersion: boolean) {
  const { t } = useTranslation()
  const about = useTypeTexts()
  if (!edited) {
    const texts = isVersion ? { context: "version" } : about
    const text = (key: string) =>
      t(`storefrontStudio.editor.preview.notShown.${key}`, texts)
    return { title: text("title"), text: text("text") }
  }
  const reason =
    edited.state !== "known"
      ? edited.state
      : edited.record.channels === "unknown"
        ? "channelsHidden"
        : "none"
  const text = (key: string) =>
    t(`${recordTexts(edited.kind)}.editor.notShown.${reason}.${key}`)
  return { title: text("title"), text: text("text") }
}

/**
 * The draft on a storefront, or a published version, or why it cannot be seen
 * there.
 */
export const Preview = ({
  type,
  title,
  entry,
  record: edited,
  version,
  locale,
  storefronts: { query, shown, current, choose },
  imageSaves,
  history,
}: {
  type: string
  title: string
  /** As it is stored. Missing for a new one. */
  entry: Entry | undefined
  /** The record of Medusa that it describes. Missing for a page. */
  record: EditedRecord | undefined
  /** The version that is shown in place of the draft, which has to be loaded. */
  version: UseQueryResult<PublishedVersion> | undefined
  /** The language that it is shown in. Missing for the original. */
  locale: string | undefined
  storefronts: ShownStorefronts
  /** How often an alt text was saved, which is live and in no draft. */
  imageSaves: number
  /** The buttons to undo and to redo, which need no storefront. */
  history: ReactNode
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [width, setWidth] = useState("desktop")
  const [reloads, setReloads] = useState(0)
  const [isExplaining, setExplaining] = useState(false)
  const explain = () => setExplaining(true)
  const reload = () => setReloads((count) => count + 1)
  const hasStorefronts = query.data !== undefined && query.data.length > 0
  const content = version ? version.data : entry?.draft
  const page: Shown | undefined = entry &&
    content && {
      entry,
      number: version?.data?.number,
      slug: content.slug,
      hasContent: type !== "page" || content.blocks.length > 0,
    }
  const notShown = useNotShown(edited, version !== undefined)

  return (
    <>
      {hasStorefronts ? (
        <PreviewBar
          type={type}
          page={page}
          record={edited?.record}
          notShown={notShown.title}
          isLoading={version !== undefined && !version.data}
          locale={locale}
          storefront={current}
          history={history}
          selector={
            <StorefrontSelect
              className="sfs-preview-storefront"
              storefronts={shown}
              current={current}
              onChoose={choose}
            />
          }
          width={width}
          onWidth={setWidth}
          onReload={reload}
        />
      ) : (
        // Nothing else in it is of use before a storefront is set up.
        <div className="sfs-preview-bar bg-ui-bg-base border-b">{history}</div>
      )}
      {hasStorefronts && version && !version.data && (
        <div className="sfs-preview-area">
          {version.isError ? (
            <Place
              icon={<ExclamationCircle aria-hidden />}
              title={t("storefrontStudio.editor.preview.versionFailed")}
              text={errorText(version.error)}
            >
              <ReloadButton
                isLoading={version.isFetching}
                onClick={() => void version.refetch()}
              />
            </Place>
          ) : (
            <LoadingPreview />
          )}
        </div>
      )}
      {current && page && (
        <PreviewFrame
          // Another version, storefront or language, or the same from the start.
          key={`${page.number}-${current.index}-${current.url}${current.preview_path}-${locale}-${reloads}`}
          type={type}
          title={title}
          id={page.entry.id}
          number={page.number}
          locale={locale}
          version={[
            page.number ?? page.entry.draft.revision,
            imageSaves,
            // A storefront gets its name and price only once it is published.
            edited?.record?.hidden ?? "",
          ].join("-")}
          hasContent={page.hasContent}
          storefront={current}
          width={width}
          onReload={reload}
          onExplain={explain}
        />
      )}
      {current && !entry && (
        <div className="sfs-preview-area">
          <EmptySheet width={width} />
        </div>
      )}
      {hasStorefronts &&
        !current &&
        (page || !version) &&
        (edited?.state === "loading" ? (
          <div className="sfs-preview-area">
            <LoadingPreview />
          </div>
        ) : (
          <Place icon={<EyeSlash aria-hidden />} {...notShown}>
            {edited?.state === "failed" && (
              <ReloadButton
                isLoading={edited.isFetching}
                onClick={edited.refetch}
              />
            )}
          </Place>
        ))}
      {query.data?.length === 0 && (
        <Place
          icon={<EyeSlash aria-hidden />}
          title={t("storefrontStudio.editor.preview.noStorefront.title")}
          text={t("storefrontStudio.editor.preview.noStorefront.text")}
        >
          <ExplainButton onClick={explain} />
        </Place>
      )}
      {!query.data && query.isError && (
        <Place
          icon={<ExclamationCircle aria-hidden />}
          title={t("storefrontStudio.editor.preview.failed")}
          text={errorText(query.error)}
        >
          <ReloadButton
            isLoading={query.isFetching}
            onClick={() => void query.refetch()}
          />
        </Place>
      )}
      {isExplaining && (
        <PreviewSetupDrawer onClose={() => setExplaining(false)} />
      )}
    </>
  )
}

/** A page without blocks. A storefront has little or nothing to show of it. */
const EmptySheet = ({
  width,
  isVersion = false,
}: {
  width: string
  /** Whether it stays so. */
  isVersion?: boolean
}) => {
  const { t } = useTranslation()
  const about = useTypeTexts()
  return (
    <div
      className="sfs-preview-page sfs-preview-sheet bg-ui-bg-base shadow-elevation-card-rest text-ui-fg-muted"
      data-width={width}
    >
      {t("storefrontStudio.editor.preview.noBlocks", {
        ...about,
        context: isVersion ? "version" : about.context,
      })}
    </div>
  )
}

const LoadingPreview = () => {
  const { t } = useTranslation()
  return (
    <div className="sfs-no-preview text-ui-fg-muted">
      <Spinner aria-hidden className="animate-spin" />
      <span className="sr-only">
        {t("storefrontStudio.editor.preview.loading")}
      </span>
    </div>
  )
}

/** What is shown in place of the storefront. */
const Place = ({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode
  title: string
  text: ReactNode
  children?: ReactNode
}) => (
  <div className="sfs-no-preview text-ui-fg-muted">
    {icon}
    <div className="flex flex-col items-center">
      <h2 className="txt-compact-medium-plus text-ui-fg-base">{title}</h2>
      <Text as="div" size="small" className="text-ui-fg-muted">
        {text}
      </Text>
    </div>
    {children && (
      <div className="flex flex-wrap items-center justify-center gap-2">
        {children}
      </div>
    )}
  </div>
)

const ExplainButton = ({ onClick }: { onClick: () => void }) => {
  const { t } = useTranslation()
  return (
    <Button type="button" size="small" variant="secondary" onClick={onClick}>
      <ArrowUpRightOnBox aria-hidden />
      {t("storefrontStudio.editor.preview.setup.open")}
    </Button>
  )
}

const ReloadButton = (props: ComponentProps<typeof Button>) => {
  const { t } = useTranslation()
  return (
    <Button {...props} type="button" size="small" variant="secondary">
      {t("storefrontStudio.editor.preview.reload")}
    </Button>
  )
}

/** Where the page is on the storefront, and what can be done with the preview. */
const PreviewBar = ({
  type,
  page,
  record,
  notShown: textNotShown,
  isLoading,
  locale,
  storefront,
  history,
  selector,
  width,
  onWidth,
  onReload,
}: {
  type: string
  /** Missing for a new entry, of which there is nothing to load yet. */
  page: Shown | undefined
  /** Missing for a page, and when it is not known. */
  record: DescribedRecord | undefined
  /** What to say when no storefront shows it. */
  notShown: string
  /** Whether it is missing because the version is not loaded. */
  isLoading: boolean
  locale: string | undefined
  /** Missing when none shows the entry. */
  storefront: Storefront | undefined
  history: ReactNode
  /** For a phone, whose header has no room for it. */
  selector: ReactNode
  width: string
  onWidth: (name: string) => void
  onReload: () => void
}) => {
  const { t } = useTranslation()
  const openTab = useOpenTab()
  const about = useTypeTexts()
  const notShown = storefront || isLoading ? undefined : textNotShown
  const reason =
    notShown ??
    (page
      ? undefined
      : t(
          `storefrontStudio.editor.preview.${isLoading ? "versionNotLoaded" : "notStored"}`,
          about
        ))

  return (
    <div className="sfs-preview-bar bg-ui-bg-base border-b">
      {history}
      <span className="sfs-preview-divider" />
      <span className="sfs-preview-address sfs-cut text-ui-fg-muted">
        {storefront &&
          (record ? (
            <Address address={recordAddress(storefront, record)} />
          ) : (
            // Nothing for a record that is not known.
            page &&
            !isRecordKind(type) && (
              <PageAddress storefront={storefront} page={page} />
            )
          ))}
      </span>
      {selector}
      <div
        role="group"
        aria-label={t("storefrontStudio.editor.preview.width")}
        className="sfs-preview-buttons"
      >
        {WIDTHS.map(({ name, icon }) => (
          <BarButton
            key={name}
            label={t(`storefrontStudio.editor.preview.widths.${name}`)}
            reason={notShown}
            aria-pressed={name === width}
            onClick={() => onWidth(name)}
          >
            {icon}
          </BarButton>
        ))}
      </div>
      <span className="sfs-preview-divider" />
      <BarButton
        label={t("storefrontStudio.editor.preview.reloadLabel")}
        reason={reason}
        onClick={onReload}
      >
        <ArrowPath />
      </BarButton>
      <BarButton
        label={t("storefrontStudio.editor.preview.newTab")}
        reason={reason}
        onClick={() =>
          storefront &&
          page &&
          void openTab(
            storefront,
            { type, id: page.entry.id, locale },
            page.number
          )
        }
      >
        <ArrowUpRightOnBox />
      </BarButton>
    </div>
  )
}

const PageAddress = ({
  storefront,
  page: { entry, slug },
}: {
  storefront: Storefront
  page: Shown
}) => {
  const isHomepage = useIsHomepageOf(storefront, entry)
  return <Address address={pageAddress(storefront, { type: entry.type, slug, isHomepage })} />
}

const Address = ({ address }: { address: string }) => {
  const { t } = useTranslation()
  const shown = address.replace(/^https?:\/\//, "")
  return (
    <span title={shown}>
      <span className="sr-only">
        {t("storefrontStudio.editor.preview.address")}{" "}
      </span>
      {shown}
    </span>
  )
}

export const BarButton = ({
  label,
  reason,
  onClick,
  ...props
}: Omit<ComponentProps<typeof IconButton>, "onClick"> & {
  label: string
  /** Why it cannot be used, if it cannot. It can still get the focus. */
  reason?: string
  onClick: () => void
}) => {
  const [isShown, setShown] = useState(false)
  return (
    <Tooltip
      side="bottom"
      content={reason ?? label}
      open={isShown}
      onOpenChange={setShown}
    >
      <IconButton
        {...props}
        type="button"
        size="small"
        variant="transparent"
        aria-label={label}
        aria-disabled={reason === undefined ? undefined : true}
        onClick={(event) => {
          if (reason === undefined) {
            onClick()
          } else {
            // Or the click would hide it again.
            event.preventDefault()
            setShown(true)
          }
        }}
      />
    </Tooltip>
  )
}

/**
 * Opens the preview in a tab of its own. Its token is a new one, because nobody
 * can renew it there.
 */
function useOpenTab() {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const fail = (description: string) =>
    toast.error(t("storefrontStudio.editor.preview.newTabFailed"), {
      description,
      // Where it does not cover the header.
      position: "bottom-right",
    })

  return async (
    storefront: Storefront,
    page: { type: string; id: string; locale: string | undefined },
    /** Of a published version. Missing for the draft. */
    number: number | undefined
  ) => {
    // Before the token is there, or the browser takes it for a pop-up.
    const tab = window.open("", "_blank")
    if (!tab) {
      fail(t("storefrontStudio.editor.preview.newTabBlocked"))
      return
    }
    try {
      const token = await createPreviewToken(page.id, number)
      // The storefront gets no hold of the admin.
      tab.opener = null
      tab.location.replace(previewAddress(storefront, { ...page, token }))
    } catch (error) {
      tab.close()
      fail(errorText(error))
    }
  }
}

/** What the page in the frame was last told, or was opened with. */
type Told = { token: string; version: string }

const PreviewFrame = ({
  type,
  id,
  number,
  locale,
  title,
  version,
  hasContent,
  storefront,
  width,
  onReload,
  onExplain,
}: {
  type: string
  id: string
  /** Of the published version that it shows. Missing for the draft. */
  number: number | undefined
  locale: string | undefined
  title: string
  /** Of what it shows. A draft has another one after each save. */
  version: string
  /** Without, a sheet in front says that there are no blocks. */
  hasContent: boolean
  storefront: Storefront
  width: string
  onReload: () => void
  onExplain: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const frame = useRef<HTMLIFrameElement>(null)
  const [origin] = useState(() => new URL(storefront.url).origin)

  const [token, setToken] = useState<string>()
  const [failure, setFailure] = useState<unknown>()
  useEffect(
    () =>
      keepToken({
        ask: () => createPreviewToken(id, number),
        onToken: setToken,
        onFailure: setFailure,
      }),
    [id, number]
  )

  /** Stays as it is, because another address would load the page again. */
  const [opened, setOpened] = useState<Told>()
  if (token !== undefined && !opened) {
    setOpened({ token, version })
  }

  /** How often it said that it listens, which it does again after a reload. */
  const [readies, setReadies] = useState(0)
  const told = useRef<Told>(undefined)
  useLayoutEffect(() => {
    if (!opened) {
      return
    }
    const receive = ({
      data,
      origin: sender,
      source,
    }: MessageEvent<unknown>) => {
      if (
        sender === origin &&
        source === frame.current?.contentWindow &&
        isRecord(data) &&
        data.source === SOURCE &&
        data.type === "ready"
      ) {
        told.current = opened
        setReadies((count) => count + 1)
      }
    }
    window.addEventListener("message", receive)
    return () => window.removeEventListener("message", receive)
  }, [opened, origin])

  const answered = useRef(0)
  const [mayAnswer] = useState(() => createLimit(MOST_ANSWERS, 60_000))
  useEffect(() => {
    if (!told.current || token === undefined) {
      return
    }
    const isAnswer = answered.current !== readies
    answered.current = readies
    const message =
      token !== told.current.token
        ? // It fetches the draft with it at once, so it needs no `refresh` too.
          { type: "token", token }
        : version !== told.current.version && { type: "refresh" }
    if (message) {
      if (isAnswer && !mayAnswer()) {
        // It stays as it was opened, and the next save tells it what it misses.
        return
      }
      frame.current?.contentWindow?.postMessage(
        { source: SOURCE, ...message },
        origin
      )
    }
    told.current = { token, version }
  }, [readies, token, version, mayAnswer, origin])

  const isReady = readies > 0
  const [isLate, setLate] = useState(false)
  useEffect(() => {
    if (opened && !isReady) {
      const timer = setTimeout(() => setLate(true), READY_WITHIN)
      return () => clearTimeout(timer)
    }
  }, [opened, isReady])

  const hasFailed = opened ? isLate && !isReady : failure !== undefined
  const adminUrl = window.location.origin

  return (
    <div className="sfs-preview-area">
      {opened && (
        <iframe
          ref={frame}
          className="sfs-preview-page sfs-preview-frame shadow-elevation-card-rest"
          data-width={width}
          data-ready={isReady}
          // It stays connected, so that the first block appears at once.
          data-empty={!hasContent}
          title={t("storefrontStudio.editor.preview.frame", { title })}
          src={previewAddress(storefront, {
            type,
            id,
            token: opened.token,
            locale,
          })}
          // Its scripts run, with its own cookies. It cannot replace the admin,
          // open windows or send forms, which would lead away from the preview.
          sandbox="allow-scripts allow-same-origin"
        />
      )}
      {!hasContent && !hasFailed && (
        <EmptySheet width={width} isVersion={number !== undefined} />
      )}
      {hasContent && !isReady && !hasFailed && <LoadingPreview />}
      <div aria-live="polite" style={{ display: "contents" }}>
        {hasFailed &&
          (opened ? (
            <Place
              icon={<ExclamationCircle aria-hidden />}
              title={t("storefrontStudio.editor.preview.late.title", {
                name: storefront.name,
              })}
              text={
                <>
                  <p>{t("storefrontStudio.editor.preview.late.text")}</p>
                  <ul className="sfs-preview-checks">
                    {["runs", "allows", "connects"].map((check) => (
                      <li key={check}>
                        {t(`storefrontStudio.editor.preview.late.${check}`, {
                          address: storefront.url + storefront.preview_path,
                          adminUrl,
                        })}
                      </li>
                    ))}
                  </ul>
                </>
              }
            >
              <ReloadButton onClick={onReload} />
              <ExplainButton onClick={onExplain} />
            </Place>
          ) : (
            <Place
              icon={<ExclamationCircle aria-hidden />}
              title={t("storefrontStudio.editor.preview.failed")}
              text={errorText(failure)}
            >
              <ReloadButton onClick={onReload} />
            </Place>
          ))}
      </div>
    </div>
  )
}
