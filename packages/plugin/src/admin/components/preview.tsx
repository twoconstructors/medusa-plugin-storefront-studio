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
  storefronts: { query, shown, current, choose },
}: {
  type: string
  title: string
  /** As it is stored. Missing for a new one. */
  entry: Entry | undefined
  storefronts: ShownStorefronts
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [width, setWidth] = useState("desktop")
  const [reloads, setReloads] = useState(0)
  const [isExplaining, setExplaining] = useState(false)
  const explain = () => setExplaining(true)

  return (
    <>
      {entry && current ? (
        <>
          <PreviewBar
            type={type}
            entry={entry}
            storefront={current}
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
            onReload={() => setReloads((count) => count + 1)}
          />
          <PreviewFrame
            // Another storefront, or the same one from the start.
            key={`${current.index}-${current.url}${current.preview_path}-${reloads}`}
            type={type}
            title={title}
            id={entry.id}
            revision={entry.draft.revision}
            storefront={current}
            width={width}
            onReload={() => setReloads((count) => count + 1)}
            onExplain={explain}
          />
        </>
      ) : (
        <>
          <div className="sfs-preview-bar bg-ui-bg-base border-b" />
          {query.data ? (
            <NoPreview
              reason={
                query.data.length === 0
                  ? "noStorefront"
                  : entry
                    ? "notShown"
                    : "notStored"
              }
              onExplain={explain}
            />
          ) : (
            query.isError && (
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
            )
          )}
        </>
      )}
      {isExplaining && (
        <PreviewSetupDrawer onClose={() => setExplaining(false)} />
      )}
    </>
  )
}

const NoPreview = ({
  reason,
  onExplain,
}: {
  /** The key of its texts. */
  reason: "noStorefront" | "notShown" | "notStored"
  onExplain: () => void
}) => {
  const { t } = useTranslation()
  return (
    <Place
      icon={<EyeSlash aria-hidden />}
      title={t(`storefrontStudio.editor.preview.${reason}.title`)}
      text={t(`storefrontStudio.editor.preview.${reason}.text`)}
    >
      {reason === "noStorefront" && <ExplainButton onClick={onExplain} />}
    </Place>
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
  <div className="sfs-no-preview flex flex-1 flex-col items-center justify-center text-ui-fg-muted">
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
  storefront,
  selector,
  width,
  onWidth,
  onReload,
}: {
  type: string
  entry: Entry
  storefront: Storefront
  /** For a phone, whose header has no room for it. */
  selector: ReactNode
  width: string
  onWidth: (name: string) => void
  onReload: () => void
}) => {
  const { t } = useTranslation()
  const isHomepage = useIsHomepageOf(storefront, entry)
  const openTab = useOpenTab()
  const address = pageAddress(storefront, {
    slug: entry.draft.slug,
    isHomepage,
  }).replace(/^https?:\/\//, "")

  return (
    <div className="sfs-preview-bar bg-ui-bg-base border-b">
      <span
        className="sfs-preview-address sfs-cut txt-compact-small text-ui-fg-subtle"
        title={address}
      >
        <span className="sr-only">
          {t("storefrontStudio.editor.preview.address")}{" "}
        </span>
        {address}
      </span>
      {selector}
      <div
        role="group"
        aria-label={t("storefrontStudio.editor.preview.width")}
        className="sfs-preview-widths"
      >
        {WIDTHS.map(({ name, icon }) => (
          <BarButton
            key={name}
            label={t(`storefrontStudio.editor.preview.widths.${name}`)}
            aria-pressed={name === width}
            onClick={() => onWidth(name)}
          >
            {icon}
          </BarButton>
        ))}
      </div>
      <BarButton
        label={t("storefrontStudio.editor.preview.reloadLabel")}
        onClick={onReload}
      >
        <ArrowPath />
      </BarButton>
      <BarButton
        label={t("storefrontStudio.editor.preview.newTab")}
        onClick={() => void openTab(storefront, { type, id: entry.id })}
      >
        <ArrowUpRightOnBox />
      </BarButton>
    </div>
  )
}

const BarButton = ({
  label,
  ...props
}: ComponentProps<typeof IconButton> & { label: string }) => (
  <Tooltip content={label} side="bottom">
    <IconButton
      {...props}
      type="button"
      size="small"
      variant="transparent"
      className="text-ui-fg-muted"
      aria-label={label}
    />
  </Tooltip>
)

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

  return async (storefront: Storefront, page: { type: string; id: string }) => {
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
type Told = { token: string; revision: number }

const PreviewFrame = ({
  type,
  id,
  title,
  revision,
  storefront,
  width,
  onReload,
  onExplain,
}: {
  type: string
  id: string
  title: string
  /** Of the draft that is stored. Another one is shown after each save. */
  revision: number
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
      setOpened({ token, revision })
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

  useEffect(() => {
    if (!told.current || token === undefined) {
      return
    }
    const send = (message: object) =>
      frame.current?.contentWindow?.postMessage(
        { source: SOURCE, ...message },
        origin
      )
    if (token !== told.current.token) {
      // It fetches the draft with it at once, so it needs no `refresh` too.
      send({ type: "token", token })
    } else if (revision !== told.current.revision) {
      send({ type: "refresh" })
    }
    told.current = { token, revision }
  }, [readies, token, revision])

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
          className="sfs-preview-frame"
          data-width={width}
          data-ready={isReady}
          title={t("storefrontStudio.editor.preview.frame", { title })}
          src={previewAddress(storefront, { type, id, token: opened.token })}
          // Its scripts run, with its own cookies. It cannot replace the admin,
          // open windows or send forms, which would lead away from the preview.
          sandbox="allow-scripts allow-same-origin"
        />
      )}
      {!isReady && !hasFailed && (
        <div className="sfs-no-preview flex flex-1 flex-col items-center justify-center text-ui-fg-muted">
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
