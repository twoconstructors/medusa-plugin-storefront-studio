import {
  Button,
  Checkbox,
  Drawer,
  Heading,
  Label,
  RadioGroup,
  Skeleton,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import type { ListedEntry } from "../lib/api/entries"
import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import {
  removeHomepage,
  setHomepage,
  useHomepages,
  type Homepage,
} from "../lib/api/homepages"
import { useSalesChannels } from "../lib/api/sales-channels"
import { useErrorText } from "../lib/texts/use-error-text"
import { usePageTitle } from "../lib/texts/use-page-title"
import type { DialogProps } from "./confirm-dialog"
import { Failure } from "./failure"

/** One request, for the default or for one sales channel. */
type Change = { name: string; run: () => Promise<unknown> }

type Result = {
  changed: string[]
  failed: { name: string; error: unknown }[]
}

/**
 * Chooses where a page is the homepage: as the default, or in single sales
 * channels. The two do not touch each other, and only what is chosen is saved.
 */
export const HomepageDialog = ({
  entry,
  onClose,
  onCloseAutoFocus,
}: DialogProps & { entry: ListedEntry }) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const pageTitle = usePageTitle()
  const refresh = useRefresh(touched.homepages)
  const stored = useHomepages(entry.id)
  const channels = useSalesChannels()
  const [chosenPlace, setPlace] = useState<Place>()
  /** Only the sales channels that were ticked or unticked. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const save = useMutation({
    mutationFn: async (changes: Change[]): Promise<Result> => {
      const result: Result = { changed: [], failed: [] }
      for (const { name, run } of changes) {
        try {
          await run()
          result.changed.push(name)
        } catch (error) {
          result.failed.push({ name, error })
        }
      }
      await refresh()
      return result
    },
    networkMode: "always",
  })

  const homepages = stored.data?.homepages ?? []
  const liveChannelIds = stored.data?.liveChannelIds ?? null
  const homepageOf = (channelId: string | null) =>
    homepages.find((homepage) => homepage.sales_channel_id === channelId)
  const defaultPage = homepageOf(null)
  const isDefault = defaultPage?.entry_id === entry.id
  const canBeDefault = liveChannelIds === null
  const options = (channels.data ?? []).map(({ id, name }): ChannelOption => {
    const own = homepageOf(id)
    const isOn = own?.entry_id === entry.id
    return {
      id,
      name,
      own,
      isOn,
      isTicked: ticks[id] ?? isOn,
      isLive: liveChannelIds === null || liveChannelIds.includes(id),
    }
  })
  const place =
    chosenPlace ??
    (canBeDefault && !options.some(({ isOn }) => isOn) ? "default" : "channels")

  const broken = [stored, channels].find(({ isError }) => isError)
  const isLoading = stored.isPending || channels.isPending

  let changes: Change[]
  if (broken || isLoading) {
    // Until it is known what is stored, everything would look like a change.
    changes = []
  } else if (place === "channels") {
    changes = options
      .filter(({ isOn, isTicked }) => isOn !== isTicked)
      .map(({ id, name, own, isTicked }) => ({
        name,
        run: () =>
          own && !isTicked ? removeHomepage(own.id) : setHomepage(id, entry.id),
      }))
  } else if (canBeDefault && !isDefault) {
    const name = t("storefrontStudio.pages.homepage.default")
    changes = [{ name, run: () => setHomepage(null, entry.id) }]
  } else {
    changes = []
  }

  const submit = () => {
    if (changes.length === 0 || save.isPending) {
      return
    }
    // Or it could switch by itself, when what is stored changes.
    setPlace(place)
    save.mutate(changes, {
      onSuccess: ({ failed }) => {
        if (failed.length === 0) {
          toast.success(t("storefrontStudio.pages.homepage.done"))
          onClose()
        } else {
          // Back to what is stored now, which was loaded again.
          setTicks({})
        }
      },
    })
  }

  const title = pageTitle(entry.draft.title)

  return (
    <Drawer open onOpenChange={() => !save.isPending && onClose()}>
      <Drawer.Content
        className="sfs-side-drawer"
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">
              {t("storefrontStudio.pages.homepage.title", { title })}
            </Heading>
          </Drawer.Title>
        </Drawer.Header>
        <form
          className="flex flex-1 flex-col overflow-hidden"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <Drawer.Body className="sfs-drawer-body">
            {/* Medusa's `InlineTip` ends its label with a colon. */}
            <div className="sfs-tip bg-ui-bg-subtle txt-compact-small text-ui-fg-subtle rounded-lg border">
              <span aria-hidden className="sfs-edits-bar" />
              <p className="sfs-notice-text">
                <strong className="font-medium text-ui-fg-base">
                  {t("storefrontStudio.pages.homepage.atOnce")}
                </strong>{" "}
                {t("storefrontStudio.pages.homepage.noPublish")}
              </p>
            </div>
            {save.data && save.data.failed.length > 0 && (
              <Failure>
                {save.data.changed.length > 0 && (
                  <p>
                    {t("storefrontStudio.pages.homepage.changed", {
                      names: save.data.changed.join(", "),
                    })}
                  </p>
                )}
                {save.data.failed.map(({ name, error }) => (
                  <p key={name}>
                    {t("storefrontStudio.pages.homepage.notChanged", {
                      name,
                      reason: errorText(error),
                    })}
                  </p>
                ))}
              </Failure>
            )}
            {broken ? (
              <div className="flex flex-col items-start gap-y-2">
                <Text size="small" role="alert">
                  {t("storefrontStudio.pages.homepage.error")}{" "}
                  {errorText(broken.error)}
                </Text>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  isLoading={broken.isFetching}
                  onClick={() => void broken.refetch()}
                >
                  {t("storefrontStudio.list.tryAgain")}
                </Button>
              </div>
            ) : isLoading ? (
              <div role="status" className="flex flex-col gap-y-2">
                <span className="sr-only">
                  {t("storefrontStudio.pages.homepage.loading")}
                </span>
                <Skeleton style={{ height: 64 }} />
                <Skeleton style={{ height: 64 }} />
              </div>
            ) : (
              <>
                <PlaceChoice
                  place={place}
                  onChange={setPlace}
                  defaultPage={defaultPage}
                  isDefault={isDefault}
                  canBeDefault={canBeDefault}
                  isDisabled={save.isPending}
                />
                {place === "channels" && (
                  <ChannelList
                    options={options}
                    defaultPage={defaultPage}
                    isDisabled={save.isPending}
                    onTick={(id, isTicked) =>
                      setTicks((current) => ({ ...current, [id]: isTicked }))
                    }
                  />
                )}
              </>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            <Drawer.Close asChild>
              <Button
                type="button"
                size="small"
                variant="secondary"
                disabled={save.isPending}
              >
                {t("storefrontStudio.dialog.cancel")}
              </Button>
            </Drawer.Close>
            <Button
              type="submit"
              size="small"
              disabled={changes.length === 0}
              isLoading={save.isPending}
            >
              {t("storefrontStudio.pages.homepage.save")}
            </Button>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  )
}

type Place = "default" | "channels"

const PlaceChoice = ({
  place,
  onChange,
  defaultPage,
  isDefault,
  canBeDefault,
  isDisabled,
}: {
  place: Place
  onChange: (place: Place) => void
  defaultPage: Homepage | undefined
  /** Whether it is this page. */
  isDefault: boolean
  canBeDefault: boolean
  isDisabled: boolean
}) => {
  const { t } = useTranslation()
  const nameOf = useHomepageName()
  const join = useJoin()

  const usedBy = isDefault
    ? t("storefrontStudio.pages.homepage.isDefault")
    : defaultPage
      ? t("storefrontStudio.pages.homepage.usedBy", {
          title: nameOf(defaultPage),
        })
      : t("storefrontStudio.pages.homepage.usedByNone")
  const channelsText = t("storefrontStudio.pages.homepage.onlySomeText")

  return (
    <RadioGroup
      aria-label={t("storefrontStudio.pages.homepage.where")}
      value={place}
      // Of the two options that are there.
      onValueChange={(value) => onChange(value as Place)}
      disabled={isDisabled}
    >
      <RadioGroup.ChoiceBox
        className="sfs-choice"
        value={"default" satisfies Place}
        disabled={isDisabled || !canBeDefault}
        label={t("storefrontStudio.pages.homepage.default")}
        description={join([
          usedBy,
          !canBeDefault && t("storefrontStudio.pages.homepage.needsAll"),
        ])}
      />
      <RadioGroup.ChoiceBox
        className="sfs-choice"
        value={"channels" satisfies Place}
        label={t("storefrontStudio.pages.homepage.onlySome")}
        description={join([
          channelsText,
          isDefault && t("storefrontStudio.pages.homepage.staysDefault"),
        ])}
      />
    </RadioGroup>
  )
}

type ChannelOption = {
  id: string
  name: string
  /** The homepage that is the channel's own, if it has one. */
  own: Homepage | undefined
  /** Whether that is this page. */
  isOn: boolean
  isTicked: boolean
  /** Whether visitors of the channel can see this page. */
  isLive: boolean
}

const ChannelList = ({
  options,
  defaultPage,
  isDisabled,
  onTick,
}: {
  options: ChannelOption[]
  defaultPage: Homepage | undefined
  isDisabled: boolean
  onTick: (channelId: string, isTicked: boolean) => void
}) => {
  const { t } = useTranslation()
  const nameOf = useHomepageName()
  const join = useJoin()
  const id = useId()

  /** What the channel shows now, and what the change means where it is not plain. */
  const describe = ({ own, isOn, isTicked, isLive }: ChannelOption): string => {
    const texts: string[] = []
    if (!isLive) {
      texts.push(t("storefrontStudio.pages.homepage.notInChannel"))
    }
    if (isOn) {
      texts.push(t("storefrontStudio.pages.homepage.showsThis"))
      if (!isTicked) {
        texts.push(
          defaultPage
            ? t("storefrontStudio.pages.homepage.willShowDefault", {
                title: nameOf(defaultPage),
              })
            : t("storefrontStudio.pages.homepage.willShowNone")
        )
      }
    } else if (own) {
      texts.push(
        t("storefrontStudio.pages.homepage.shows", { title: nameOf(own) })
      )
      if (isTicked && own.slug !== null) {
        texts.push(
          t("storefrontStudio.pages.homepage.staysAt", {
            address: `/${own.slug}`,
          })
        )
      }
    } else {
      texts.push(
        defaultPage
          ? t("storefrontStudio.pages.homepage.showsDefault", {
              title: nameOf(defaultPage),
            })
          : t("storefrontStudio.pages.homepage.showsNone")
      )
    }
    return join(texts)
  }

  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-y-2">
      <Text id={id} size="small" leading="compact" weight="plus">
        {t("storefrontStudio.pages.homepage.channels")}
      </Text>
      <div className="flex flex-col rounded-lg bg-ui-bg-base shadow-elevation-card-rest">
        {options.map((option, index) => {
          const optionId = `${id}-${option.id}`
          return (
            <div
              key={option.id}
              className={`sfs-homepage-channel${index > 0 ? " border-t" : ""}`}
            >
              <Checkbox
                id={optionId}
                className="shrink-0"
                aria-describedby={`${optionId}-text`}
                checked={option.isTicked}
                // One that is on can always be given back.
                disabled={isDisabled || (!option.isLive && !option.isOn)}
                onCheckedChange={(isTicked) =>
                  onTick(option.id, isTicked === true)
                }
              />
              <div className="flex flex-col">
                <Label htmlFor={optionId} size="small" weight="plus">
                  {option.name}
                </Label>
                <span
                  id={`${optionId}-text`}
                  className="sfs-hint text-ui-fg-muted"
                >
                  {describe(option)}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** One text as it is, and several as sentences. Without a full stop, as drawn. */
const useJoin = () => {
  const { t } = useTranslation()
  return (texts: (string | false)[]): string => {
    const said = texts.filter((text) => text !== false)
    const [first, ...others] = said
    return first !== undefined && others.length === 0
      ? first
      : said
          .map((text) => t("storefrontStudio.pages.homepage.sentence", { text }))
          .join(" ")
  }
}

/** A homepage by its title, also when visitors cannot see it. */
const useHomepageName = () => {
  const { t } = useTranslation()
  const pageTitle = usePageTitle()
  return ({ title, slug }: Homepage): string =>
    slug === null
      ? t("storefrontStudio.pages.homepage.offline", {
          title: pageTitle(title),
        })
      : pageTitle(title)
}
