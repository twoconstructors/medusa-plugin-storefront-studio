import {
  Button,
  Drawer,
  Heading,
  Input,
  RadioGroup,
  Select,
  Skeleton,
  toast,
} from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import type { MenuPlace } from "../lib/api/entries"
import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import {
  createMenu,
  menuAt,
  useMenuTitle,
  type KnownMenu,
  type Menus,
} from "../lib/api/menus"
import { useErrorText } from "../lib/texts/use-error-text"
import { asShown } from "../lib/texts/use-page-title"
import { ActionButton } from "./action-button"
import { Failure } from "./failure"
import { FormField } from "./form-field"
import { ListFailure } from "./list-parts"

type User = "default" | "channel"

/** Stands for no menu to copy: a select cannot have an empty value. */
const EMPTY = "empty"

/** Makes the menu of a place, which nobody sees until it is published. */
export const CreateMenuDrawer = ({
  known,
  onCreated,
  onClose,
  onCloseAutoFocus,
}: {
  known: Menus
  /** With the id of the new one, or of the one that was there. */
  onCreated: (id: string) => void
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) => {
  const { t } = useTranslation()
  const [isBusy, setBusy] = useState(false)
  const { menus, places, error } = known
  const isKnown = Boolean(menus && places) && !known.channels.isPending
  // Then it stays: channels that cannot be loaded are pending each time they are asked
  // for again, also while the menu is made.
  const [wasKnown, setKnown] = useState(isKnown)
  if (isKnown && !wasKnown) {
    setKnown(true)
  }

  return (
    <Drawer open onOpenChange={() => !isBusy && onClose()}>
      <Drawer.Content
        className="sfs-side-drawer sfs-add-settings"
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{t("storefrontStudio.menus.new.title")}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        {menus && places && (isKnown || wasKnown) ? (
          <CreateMenuForm
            known={known}
            menus={menus}
            places={places}
            onBusy={setBusy}
            onCreated={onCreated}
            onClose={onClose}
          />
        ) : (
          <Drawer.Body className="sfs-drawer-body">
            {error ? (
              <ListFailure
                text={t("storefrontStudio.menus.error")}
                failed={known}
              />
            ) : (
              <div role="status">
                <span className="sr-only">
                  {t("storefrontStudio.menus.loading")}
                </span>
                <Skeleton style={{ height: 285 }} />
              </div>
            )}
          </Drawer.Body>
        )}
      </Drawer.Content>
    </Drawer>
  )
}

const CreateMenuForm = ({
  known,
  menus,
  places,
  onBusy,
  onCreated,
  onClose,
}: {
  known: Menus
  menus: KnownMenu[]
  places: MenuPlace[]
  onBusy: (isBusy: boolean) => void
  onCreated: (id: string) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.menus.new.${key}`, values)
  const errorText = useErrorText()
  const menuTitle = useMenuTitle()
  const refresh = useRefresh(touched.menus)
  const usedById = useId()

  const channels = known.channels.data ?? []
  // With one sales channel, the default menu is the only one that makes sense.
  const canChoose = channels.length > 1 || known.channelsProblem !== undefined
  const isFull = ({ role }: MenuPlace) =>
    menuAt(menus, role, null) !== undefined &&
    (!canChoose || channels.every(({ id }) => menuAt(menus, role, id)))

  const [title, setTitle] = useState("")
  const [place, setPlace] = useState(
    () =>
      (
        places.find(({ role }) => !menuAt(menus, role, null)) ??
        places.find((place) => !isFull(place)) ??
        places[0]
      )?.role ?? ""
  )
  const [chosenUser, setUser] = useState<User>()
  const [chosenChannel, setChannel] = useState<string>()
  const [chosenStart, setStart] = useState<string>()

  const ofAll = menuAt(menus, place, null)
  const user: User = chosenUser ?? (ofAll && canChoose ? "channel" : "default")
  const channel = channels.find(({ id }) => id === chosenChannel)
  const start =
    chosenStart ?? (user === "channel" && ofAll ? ofAll.id : EMPTY)
  const channelId = user === "channel" ? (channel?.id ?? "") : null
  const create = useMutation({
    mutationFn: createMenu,
    // Also after an error, such as of a channel that is deleted.
    onSettled: refresh,
    networkMode: "always",
  })
  const { isPending } = create
  // After an error, what is there now can be what was asked for: trying again finds out.
  const wasTried =
    create.isError &&
    create.variables.place === place &&
    create.variables.channelId === channelId
  const taken = wasTried ? undefined : menuAt(menus, place, channelId)

  let reason: string | undefined
  if (asShown(title) === "") {
    reason = text("needsName")
  } else if (place === "") {
    reason = text("noPlaces")
  } else if (user === "channel" && !channel) {
    reason = text("needsChannel")
  } else if (taken) {
    reason = text("taken", { title: menuTitle(taken.title) })
  }

  const submit = () => {
    if (reason !== undefined || isPending) {
      return
    }
    // What was suggested can be another once it is known what is there now.
    setUser(user)
    setStart(start)
    onBusy(true)
    create.mutate(
      {
        title: title.trim(),
        place,
        channelId,
        copyFrom: start === EMPTY ? "" : start,
      },
      {
        onSuccess: (made) => {
          toast[made.wasThere ? "info" : "success"](
            text(made.wasThere ? "wasThere" : "done", {
              title: menuTitle(made.title),
            })
          )
          onCreated(made.id)
        },
        onSettled: () => onBusy(false),
      }
    )
  }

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
        {!isPending && create.isError && (
          <Failure key={create.submittedAt}>{errorText(create.error)}</Failure>
        )}
        <FormField label={text("name")} error={undefined} hint={text("nameHint")}>
          {(control) => (
            <Input
              {...control}
              autoFocus
              className="sfs-input"
              autoComplete="off"
              disabled={isPending}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </FormField>
        <FormField
          label={text("place")}
          kind="select"
          error={undefined}
          hint={text(places.length === 0 ? "noPlaces" : "placeHint")}
        >
          {(control) => (
            <Select
              value={place}
              onValueChange={(place) => {
                setPlace(place)
                // What was chosen can be taken in this one.
                setUser(undefined)
                setChannel(undefined)
              }}
              disabled={isPending || places.length === 0}
            >
              <Select.Trigger
                {...control}
                className="sfs-input"
                aria-label={text("place")}
              >
                <Select.Value />
              </Select.Trigger>
              <Select.Content className="sfs-options">
                {places.map((place) => (
                  <Select.Item
                    key={place.role}
                    value={place.role}
                    disabled={isFull(place)}
                  >
                    {isFull(place)
                      ? text("placeTaken", { name: place.name })
                      : place.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          )}
        </FormField>
        {canChoose && (
          <div className="flex flex-col gap-y-2">
            <span id={usedById} className="txt-compact-small-plus">
              {text("usedBy")}
            </span>
            <RadioGroup
              aria-labelledby={usedById}
              value={user}
              // Of the two options that are there.
              onValueChange={(value) => setUser(value as User)}
              disabled={isPending}
            >
              <RadioGroup.ChoiceBox
                className="sfs-choice"
                value={"default" satisfies User}
                disabled={isPending || ofAll !== undefined}
                label={text("default")}
                description={
                  ofAll
                    ? text("defaultTaken", { title: menuTitle(ofAll.title) })
                    : text("defaultText")
                }
              />
              <RadioGroup.ChoiceBox
                className="sfs-choice"
                value={"channel" satisfies User}
                disabled={isPending || known.channelsProblem !== undefined}
                label={text("channel")}
                description={
                  known.channelsProblem
                    ? t(known.channelsProblem)
                    : text("channelText")
                }
              />
            </RadioGroup>
          </div>
        )}
        {user === "channel" && (
          <FormField
            label={text("salesChannel")}
            kind="select"
            error={undefined}
          >
            {(control) => (
              <Select
                // With `undefined`, it would go on showing one that is gone.
                value={channel?.id ?? ""}
                onValueChange={setChannel}
                disabled={isPending}
              >
                <Select.Trigger
                  {...control}
                  className="sfs-input"
                  aria-label={text("salesChannel")}
                >
                  <Select.Value placeholder={text("chooseChannel")} />
                </Select.Trigger>
                <Select.Content className="sfs-options">
                  {channels.map(({ id, name }) => {
                    const own = menuAt(menus, place, id)
                    return (
                      <Select.Item
                        key={id}
                        value={id}
                        disabled={own !== undefined}
                      >
                        {own
                          ? text("channelTaken", {
                              name,
                              title: menuTitle(own.title),
                            })
                          : name}
                      </Select.Item>
                    )
                  })}
                </Select.Content>
              </Select>
            )}
          </FormField>
        )}
        <FormField label={text("start")} kind="select" error={undefined}>
          {(control) => (
            <Select
              value={start}
              onValueChange={setStart}
              disabled={isPending || menus.length === 0}
            >
              <Select.Trigger
                {...control}
                className="sfs-input"
                aria-label={text("start")}
              >
                <Select.Value />
              </Select.Trigger>
              <Select.Content className="sfs-options">
                <Select.Item value={EMPTY}>{text("empty")}</Select.Item>
                {menus.map(({ id, title }) => (
                  <Select.Item key={id} value={id}>
                    {text("copy", { title: menuTitle(title) })}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          )}
        </FormField>
        <p className="sfs-hint text-ui-fg-muted">{text("notYet")}</p>
      </Drawer.Body>
      <Drawer.Footer>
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
          {text("create")}
        </ActionButton>
      </Drawer.Footer>
    </form>
  )
}
