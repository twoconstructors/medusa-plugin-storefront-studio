import { Channels } from "@medusajs/icons"
import {
  Button,
  clx,
  Drawer,
  Heading,
  Input,
  Select,
  Skeleton,
  toast,
} from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router-dom"
import { parseTarget, withoutDomain } from "../../definitions/links"
import { useContentPermissions } from "../lib/api/content-permissions"
import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import { kindKey } from "../lib/link-kinds"
import { useLinkTargets } from "../lib/api/link-targets"
import {
  isInAll,
  isReached,
  linkOfRedirect,
  saveRedirect,
  useHiddenBy,
  useRedirect,
  useRefusedFields,
  withoutProtocol,
  type HiddenBy,
  type Redirect,
  type RedirectValues,
} from "../lib/api/redirects"
import { useSalesChannels, type SalesChannel } from "../lib/api/sales-channels"
import { NEW_ENTRY, REDIRECTS_PATH } from "../lib/sections"
import { showsChannels } from "../lib/storefronts"
import { useTextsOf } from "../lib/texts/type-texts"
import { isMissing } from "../lib/api/errors"
import { useErrorText } from "../lib/texts/use-error-text"
import { useStorefronts } from "../lib/api/use-storefronts"
import { ActionButton } from "./action-button"
import { Failure } from "./failure"
import { FormField } from "./form-field"
import {
  LinkChoiceFields,
  linkOf,
  missingKey,
  toChoice,
  type LinkChoice,
} from "./link-drawer"
import { LoadFailure } from "./load-failure"
import { DeleteRedirectDialog, focusRedirectList } from "./redirect-list"
import { Tip, TipTitle } from "./tip"

const text = "storefrontStudio.redirects.form"

/** The way back to the list, with its search and filters. */
export function useBackToRedirects() {
  const navigate = useNavigate()
  const { search } = useLocation()
  return () =>
    void navigate({ pathname: REDIRECTS_PATH, search }, { replace: true })
}

/** One redirect, or a new one without an id, over the list that it was opened from. */
export const RedirectDrawer = ({ id }: { id: string | undefined }) => {
  const { t } = useTranslation()
  const close = useBackToRedirects()
  const refresh = useRefresh(touched.redirects)
  const opened = useRedirect(id)
  // Not shown any longer once it is deleted, also by someone else.
  const redirect = isMissing(opened.error) ? undefined : opened.data
  const channels = useSalesChannels()
  const [isBusy, setBusy] = useState(false)
  /** The dialog takes the drawer's place, and gives it back. */
  const [deleting, setDeleting] = useState<Redirect>()
  const isDeleted = useRef(false)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const hidden = deleting ? "sfs-out-of-sight" : undefined
  const isNew = id === undefined
  const notToDelete = useContentPermissions().reasonNotTo("delete")
  // Then it stays, also while the channels are loaded again.
  const [isReady, setReady] = useState(false)
  if (!isReady && (isNew || redirect) && !channels.isPending) {
    setReady(true)
  }

  return (
    <Drawer open onOpenChange={() => !isBusy && close()}>
      <Drawer.Content
        className={clx("sfs-side-drawer", hidden)}
        overlayProps={{ className: hidden }}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          focusRedirectList(id ?? NEW_ENTRY)
        }}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{t(`${text}.${isNew ? "create" : "edit"}`)}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        {opened.isError && !redirect ? (
          <LoadFailure
            texts={text}
            error={opened.error}
            isFetching={opened.isFetching}
            onRetry={() => void opened.refetch()}
            onClose={() => {
              // The list below can still have it.
              void refresh()
              close()
            }}
          />
        ) : isReady && (isNew || redirect) ? (
          <RedirectForm
            redirect={redirect}
            channels={channels}
            onBusy={setBusy}
            onClose={close}
            deleteButton={
              redirect && (
                <ActionButton
                  ref={deleteButton}
                  variant="transparent"
                  className="sfs-remove-link sfs-error"
                  reason={notToDelete}
                  disabled={isBusy}
                  onClick={() => setDeleting(redirect)}
                >
                  {t(`${text}.delete`)}
                </ActionButton>
              )
            }
          />
        ) : (
          <Drawer.Body role="status" className="sfs-drawer-body">
            <span className="sr-only">{t(`${text}.loading`)}</span>
            {[56, 56, 56, 56].map((height, index) => (
              <Skeleton key={index} style={{ height }} />
            ))}
          </Drawer.Body>
        )}
      </Drawer.Content>
      {deleting && (
        <DeleteRedirectDialog
          redirect={deleting}
          onDone={() => {
            isDeleted.current = true
          }}
          onClose={() => {
            // After a delete, the drawer goes too, and is not seen again.
            if (isDeleted.current) {
              close()
            } else {
              setDeleting(undefined)
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            deleteButton.current?.focus()
          }}
        />
      )}
    </Drawer>
  )
}

/** Stands for all channels: a select cannot have an empty value. */
const ALL = "all"

/** How long a pause in typing asks what is at the address, in milliseconds. */
const CHECK_DELAY = 300

const RedirectForm = ({
  redirect,
  channels,
  onBusy,
  onClose,
  deleteButton,
}: {
  redirect: Redirect | undefined
  channels: ReturnType<typeof useSalesChannels>
  onBusy: (isBusy: boolean) => void
  onClose: () => void
  deleteButton: ReactNode
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const refusedFields = useRefusedFields()
  const textsOf = useTextsOf()
  const refresh = useRefresh(touched.redirects)

  const [path, setPath] = useState(redirect?.path ?? "")
  const [choice, setChoice] = useState<LinkChoice>(() =>
    toChoice(redirect ? linkOfRedirect(redirect) : "")
  )
  const [channelId, setChannelId] = useState(redirect?.sales_channel_id ?? null)
  /** Refused here or by the server, by field, until the field is changed. */
  const [refused, setRefused] = useState<ReturnType<typeof refusedFields>>({})

  const address = withoutDomain(path).trim()
  const hiddenBy = useHiddenBy(useSettled(address, CHECK_DELAY), channelId)
  const isHidden = hiddenBy !== null && isInAll(hiddenBy, channels.data)
  const { kind } = choice
  const link = linkOf(choice) ?? ""
  const targets = useLinkTargets([link])
  const target = targets.find(link)
  // One that is gone or not allowed is said at the field already.
  const isOffline =
    target !== undefined &&
    !isReached(target, channelId) &&
    target.status !== "unknown" &&
    target.status !== "not_allowed"
  const value = (choice.values[kind] ?? "").trim()

  const save = useMutation({
    mutationFn: (values: RedirectValues) => saveRedirect(redirect?.id, values),
    // Also after an error, which can mean that the list is out of date. The form can be
    // gone after that.
    onSettled: () => {
      onBusy(false)
      return refresh()
    },
    networkMode: "always",
  })
  const { isPending } = save
  const notToSave = useContentPermissions().reasonNotTo(
    redirect ? "update" : "create"
  )
  const isDisabled = isPending || notToSave !== undefined
  const isForField =
    save.isError && Object.keys(refusedFields(save.error)).length > 0

  const reason =
    notToSave ??
    (address === ""
      ? t(`${text}.needsAddress`)
      : value === ""
        ? t(missingKey(kind), textsOf(kind))
        : undefined)

  const submit = () => {
    if (reason !== undefined || isPending) {
      return
    }
    const link = linkOf(choice)
    // Neither is a place that a visitor can be sent to.
    if (link === null || /^(mailto|tel):/i.test(link)) {
      setRefused({ target: t("storefrontStudio.redirects.refused.invalid_link") })
      return
    }
    setPath(address)
    setRefused({})
    onBusy(true)
    save.mutate(
      { path: address, link, sales_channel_id: channelId },
      {
        onSuccess: () => {
          toast.success(t(`${text}.${redirect ? "saved" : "created"}`))
          onClose()
        },
        onError: (error) => setRefused(refusedFields(error)),
      }
    )
  }
  const withoutRefusal = (field: keyof typeof refused) =>
    setRefused(({ [field]: _, ...others }) => others)

  return (
    <form
      noValidate
      className="flex flex-1 flex-col overflow-hidden"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Drawer.Body className="sfs-drawer-body">
        {!isPending && save.isError && !isForField && (
          <Failure key={save.submittedAt}>{errorText(save.error)}</Failure>
        )}
        <FormField
          label={t(`${text}.address`)}
          error={refused.address}
          warning={
            hiddenBy && (
              <LiveHere hiddenBy={hiddenBy} channels={channels.data} />
            )
          }
          hint={t(`${text}.addressHint`)}
        >
          {(control) => (
            <Input
              {...control}
              autoFocus={!redirect}
              className="sfs-input"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              inputMode="url"
              placeholder={t(`${text}.addressExample`)}
              disabled={isDisabled}
              value={path}
              onChange={(event) => {
                withoutRefusal("address")
                setPath(event.target.value)
              }}
              onBlur={() => setPath(address)}
            />
          )}
        </FormField>
        <LinkChoiceFields
          label={t(`${text}.target`)}
          isCompact
          isDisabled={isDisabled}
          choice={choice}
          isRefused={false}
          error={refused.target}
          warning={
            isOffline && (
              <>
                <TipTitle>
                  {t(`${text}.offline.title`, {
                    problem:
                      // Live, but elsewhere.
                      targets.problemOf(link) ?? t(`${text}.offline.channel`),
                  })}
                </TipTitle>{" "}
                {t(`${text}.offline.text`)}
              </>
            )
          }
          onChange={(choice) => {
            withoutRefusal("target")
            setChoice(choice)
          }}
        />
        <ChannelField
          channels={channels}
          value={channelId}
          error={refused.channel}
          isDisabled={isDisabled}
          onChange={(id) => {
            // The same address can be free in another channel.
            setRefused({})
            setChannelId(id)
          }}
        />
        <Visitors
          address={address}
          link={link}
          channelId={channelId}
          hiddenBy={isHidden ? hiddenBy : null}
        />
        {!isHidden && (
          <Tip>{t(`${text}.permanent.${permanentKey(kind)}`, textsOf(kind))}</Tip>
        )}
      </Drawer.Body>
      <Drawer.Footer>
        {deleteButton}
        {/* For the Enter key, which needs one in a form with two fields. */}
        <button type="submit" hidden />
        <Button
          type="button"
          size="small"
          variant="secondary"
          disabled={isPending}
          onClick={onClose}
        >
          {t("storefrontStudio.dialog.cancel")}
        </Button>
        <ActionButton
          reason={isPending ? undefined : reason}
          isBusy={isPending}
          isLoading={isPending}
          onClick={submit}
        >
          {t(`${text}.save`)}
        </ActionButton>
      </Drawer.Footer>
    </form>
  )
}

const permanentKey = (kind: string) =>
  kind === "address" ? kind : kindKey(kind)

/** The value, once it has not changed for a while. */
function useSettled(value: string, delay: number): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

/** What is about something live, in the words for its type. */
function useLiveText() {
  const { t } = useTranslation()
  const textsOf = useTextsOf()
  return (key: string, { type, title }: HiddenBy) =>
    t(`${text}.live.${key}`, {
      ...textsOf(type),
      title,
      context: kindKey(type),
    })
}

const LiveHere = ({
  hiddenBy,
  channels,
}: {
  hiddenBy: HiddenBy
  channels: SalesChannel[] | undefined
}) => {
  const { t } = useTranslation()
  const liveText = useLiveText()
  const isInSome = !isInAll(hiddenBy, channels)
  return (
    <>
      <TipTitle>{liveText("title", hiddenBy)}</TipTitle>{" "}
      {isInSome
        ? t(`${text}.live.inSome`, {
            title: hiddenBy.title,
            channels: hiddenBy.sales_channel_ids
              ?.map(
                (id) =>
                  channels?.find((channel) => channel.id === id)?.name ??
                  t("storefrontStudio.menus.usedBy.unknown")
              )
              .join(", "),
          })
        : liveText("text", hiddenBy)}
    </>
  )
}

const ChannelField = ({
  channels: { data: channels, isError },
  value,
  error,
  isDisabled,
  onChange,
}: {
  channels: ReturnType<typeof useSalesChannels>
  /** `null` for all. */
  value: string | null
  error: string | undefined
  isDisabled: boolean
  onChange: (value: string | null) => void
}) => {
  const { t } = useTranslation()
  const label = t(`${text}.channel`)
  // With one sales channel, there is nothing to choose.
  if (channels?.length === 1 && value === null) {
    return null
  }
  const isUnknown =
    value !== null && !channels?.some((channel) => channel.id === value)
  const withIcon = (name: string) => (
    <span className="sfs-kind">
      <span aria-hidden className="text-ui-fg-muted">
        <Channels />
      </span>
      {name}
    </span>
  )
  return (
    <FormField
      label={label}
      kind="select"
      error={error}
      hint={
        isError && !channels
          ? t("storefrontStudio.channels.error")
          : t(`${text}.channelHint`)
      }
    >
      {(control) => (
        <Select
          value={value ?? ALL}
          onValueChange={(next) => onChange(next === ALL ? null : next)}
          disabled={isDisabled}
        >
          <Select.Trigger
            {...control}
            className="sfs-input"
            aria-label={label}
          >
            <Select.Value />
          </Select.Trigger>
          <Select.Content className="sfs-options">
            <Select.Item value={ALL}>
              {withIcon(t(`${text}.allChannels`))}
            </Select.Item>
            {isUnknown && (
              <Select.Item value={value}>
                {withIcon(
                  t(
                    channels
                      ? "storefrontStudio.channels.deleted"
                      : "storefrontStudio.messages.channelNotLoaded"
                  )
                )}
              </Select.Item>
            )}
            {channels?.map(({ id, name }) => (
              <Select.Item key={id} value={id}>
                {withIcon(name)}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      )}
    </FormField>
  )
}

/** What happens to a visitor, on the first storefront that the redirect is for. */
const Visitors = ({
  address,
  link,
  channelId,
  hiddenBy,
}: {
  address: string
  link: string
  channelId: string | null
  hiddenBy: HiddenBy | null
}) => {
  const { t } = useTranslation()
  const liveText = useLiveText()
  const targets = useLinkTargets([link])
  const { data: storefronts } = useStorefronts()
  const storefront = storefronts?.find((storefront) =>
    showsChannels(storefront, channelId === null ? null : [channelId])
  )
  const url = withoutProtocol(storefront?.url ?? "")
  // An old address is the whole part after the domain.
  const host = url.split("/")[0]

  const seen = (): string => {
    if (hiddenBy) {
      return liveText("see", hiddenBy)
    }
    const target = targets.find(link)
    if (target) {
      return target.status === "not_allowed"
        ? targets.textOf(link)
        : !isReached(target, channelId)
          ? t(`${text}.notFound`)
          : target.url === null
            ? targets.textOf(link)
            : url + target.url
    }
    return parseTarget(link)
      ? // It is there in a moment.
        ""
      : link.startsWith("/")
        ? host + link
        : withoutProtocol(link)
  }
  const rows = [
    { key: "open", value: address.startsWith("/") ? host + address : "" },
    { key: "see", value: seen() },
  ]
  return (
    <div className="shadow-elevation-card-rest rounded-lg">
      <table className="sfs-visitors">
        <caption className="txt-compact-small-plus text-ui-fg-muted">
          {t(`${text}.visitors`)}
        </caption>
        <tbody>
          {rows.map(({ key, value }) => (
            <tr key={key} className="border-t">
              <th scope="row" className="font-normal text-ui-fg-muted">
                {t(`${text}.${key}`)}
              </th>
              <td>{value || "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
