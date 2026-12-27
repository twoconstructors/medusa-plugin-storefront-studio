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
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"
import { createLimit } from "../lib/create-limit"
import { createPreviewToken, type Entry } from "../lib/entries"
import { keepToken } from "../lib/keep-token"
import { pageAddress, previewAddress, type Storefront } from "../lib/storefronts"
import { useErrorText } from "../lib/use-error-text"
import { useIsHomepageOf, type ShownStorefronts } from "../lib/use-storefronts"
import { PreviewSetupDrawer } from "./preview-setup-drawer"
import { StorefrontSelect } from "./storefront-select"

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

/** The draft on a storefront, or why it cannot be seen there. */
export const Preview = ({
  type,
  title,
  entry,
  locale,
  storefronts: { query, shown, current, choose },
  imageSaves,
  history,
}: {
  type: string
  title: string
  /** As it is stored. Missing for a new one. */
  entry: Entry | undefined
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

  return (
    <>
      {hasStorefronts ? (
        <PreviewBar
          type={type}
          entry={entry}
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
      {current && entry && (
        <PreviewFrame
          // Another storefront or language, or the same one from the start.
          key={`${current.index}-${current.url}${current.preview_path}-${locale}-${reloads}`}
          type={type}
          title={title}
          id={entry.id}
          locale={locale}
          version={`${entry.draft.revision}-${imageSaves}`}
          hasBlocks={entry.draft.blocks.length > 0}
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
      {hasStorefronts && !current && (
        <Place
          icon={<EyeSlash aria-hidden />}
          title={t("storefrontStudio.editor.preview.notShown.title")}
          text={t("storefrontStudio.editor.preview.notShown.text")}
        />
      )}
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
            onClick={() => query.refetch()}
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
const EmptySheet = ({ width }: { width: string }) => {
  const { t } = useTranslation()
  return (
    <div
      className="sfs-preview-page sfs-preview-sheet bg-ui-bg-base shadow-elevation-card-rest text-ui-fg-muted"
      data-width={width}
    >
      {t("storefrontStudio.editor.preview.noBlocks")}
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
  entry,
  locale,
  storefront,
  history,
  selector,
  width,
  onWidth,
  onReload,
}: {
  type: string
  /** Missing for a new one, of which there is nothing to load yet. */
  entry: Entry | undefined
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
  const notShown = storefront
    ? undefined
    : t("storefrontStudio.editor.preview.notShown.title")
  const reason =
    notShown ??
    (entry ? undefined : t("storefrontStudio.editor.preview.notStored"))

  return (
    <div className="sfs-preview-bar bg-ui-bg-base border-b">
      {history}
      <span className="sfs-preview-divider" />
      <span className="sfs-preview-address sfs-cut text-ui-fg-muted">
        {storefront && entry && (
          <PageAddress storefront={storefront} entry={entry} />
        )}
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
          entry &&
          void openTab(storefront, { type, id: entry.id, locale })
        }
      >
        <ArrowUpRightOnBox />
      </BarButton>
    </div>
  )
}

const PageAddress = ({
  storefront,
  entry,
}: {
  storefront: Storefront
  entry: Entry
}) => {
  const { t } = useTranslation()
  const isHomepage = useIsHomepageOf(storefront, entry)
  const address = pageAddress(storefront, {
    slug: entry.draft.slug,
    isHomepage,
  }).replace(/^https?:\/\//, "")

  return (
    <span title={address}>
      <span className="sr-only">
        {t("storefrontStudio.editor.preview.address")}{" "}
      </span>
      {address}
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
    page: { type: string; id: string; locale: string | undefined }
  ) => {
    // Before the token is there, or the browser takes it for a pop-up.
    const tab = window.open("", "_blank")
    if (!tab) {
      fail(t("storefrontStudio.editor.preview.newTabBlocked"))
      return
    }
    try {
      const token = await createPreviewToken(page.id)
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
  locale,
  title,
  version,
  hasBlocks,
  storefront,
  width,
  onReload,
  onExplain,
}: {
  type: string
  id: string
  locale: string | undefined
  title: string
  /** Of what it shows. It has another one after each save. */
  version: string
  /** Whether that draft has any. Without, a sheet that says so is in front. */
  hasBlocks: boolean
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
        ask: () => createPreviewToken(id),
        onToken: setToken,
        onFailure: setFailure,
      }),
    [id]
  )

  /** Stays as it is, because another address would load the page again. */
  const [opened, setOpened] = useState<Told>()
  useEffect(() => {
    if (token !== undefined && !opened) {
      setOpened({ token, version })
    }
  }, [token])

  /** How often it said that it listens, which it does again after a reload. */
  const [readies, setReadies] = useState(0)
  const told = useRef<Told>(undefined)
  useLayoutEffect(() => {
    if (!opened) {
      return
    }
    const receive = ({ data, origin: sender, source }: MessageEvent) => {
      if (
        sender === origin &&
        source === frame.current?.contentWindow &&
        data?.source === SOURCE &&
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
  }, [readies, token, version])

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
          data-empty={!hasBlocks}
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
      {!hasBlocks && !hasFailed && <EmptySheet width={width} />}
      {hasBlocks && !isReady && !hasFailed && (
        <div className="sfs-no-preview text-ui-fg-muted">
          <Spinner aria-hidden className="animate-spin" />
          <span className="sr-only">
            {t("storefrontStudio.editor.preview.loading")}
          </span>
        </div>
      )}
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
