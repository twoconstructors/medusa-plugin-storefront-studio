import { touched } from "../lib/api/query-keys"
import { useRefresh } from "../lib/api/request"
import {
  Button,
  Drawer,
  Heading,
  Label,
  RadioGroup,
  Select,
  toast,
} from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  createSettings,
  loadSettingsSets,
  type SettingsSets,
} from "../lib/api/settings-sets"
import { useErrorText } from "../lib/texts/use-error-text"
import { Failure } from "./failure"
import { focusAddSettings } from "./settings-bar"

type Start = "copy" | "empty"

/** What came of it: the settings to open, or `undefined` when nothing was made. */
type Result = { id: string; wasThere: boolean } | undefined

/** Gives a sales channel settings of its own, which nobody sees until they are published. */
export const AddSettingsDrawer = ({
  known,
  hasDefault,
  onSave,
  onOpen,
  onClose,
}: {
  known: SettingsSets
  /** Whether there are default settings to copy. */
  hasDefault: boolean
  /** Saves the form behind it, and tells whether all of it is. */
  onSave: () => Promise<boolean>
  /** With the id of the settings that the channel has now. */
  onOpen: (id: string) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.settings.sets.add.${key}`, values)
  const errorText = useErrorText()
  const refresh = useRefresh(touched.settings)
  const id = useId()

  const options = known.channels.map((channel) => ({
    ...channel,
    hasOwn: known.sets.some(({ channelId }) => channelId === channel.id),
  }))
  const free = options.filter(({ hasOwn }) => !hasOwn)
  const [chosenId, setChosenId] = useState<string>()
  const [chosenStart, setStart] = useState<Start>("copy")
  const start = hasDefault ? chosenStart : "empty"

  const create = useMutation({
    mutationFn: async (channelId: string): Promise<Result> => {
      // A copy has what the form shows. It is also about to be left.
      if (!(await onSave())) {
        return undefined
      }
      // Someone else can have made them, or an earlier attempt without an answer.
      const there = (await loadSettingsSets()).find(
        (set) => set.channelId === channelId
      )
      return there
        ? { id: there.id, wasThere: true }
        : {
            id: await createSettings(channelId, start === "copy"),
            wasThere: false,
          }
    },
    // Also after an error, such as of a channel that is deleted.
    onSettled: refresh,
    networkMode: "always",
  })
  const { isPending, variables, submittedAt } = create
  const channel =
    chosenId !== undefined && !known.isGone(chosenId)
      ? // Also when it has its own by now, such as after a lost answer: "Create" opens
        // them then. Another one in its place would get settings that nobody asked for.
        options.find(({ id }) => id === chosenId)
      : // With only one left, there is nothing to choose.
        free.length === 1
        ? free[0]
        : undefined
  const isUnsaved = create.isSuccess && create.data === undefined
  const isGone = create.isError && variables !== undefined && known.isGone(variables)

  const submit = () => {
    if (!channel || isPending) {
      return
    }
    const { id, name } = channel
    // It stays chosen, also when it was the only one left.
    setChosenId(id)
    create.mutate(id, {
      onSuccess: (made) => {
        if (made) {
          const key = made.wasThere ? "wasThere" : "done"
          toast[made.wasThere ? "info" : "success"](text(key, { name }))
          onOpen(made.id)
        }
      },
    })
  }

  return (
    <Drawer open onOpenChange={() => !isPending && onClose()}>
      <Drawer.Content
        className="sfs-side-drawer sfs-add-settings"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          focusAddSettings()
        }}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{text("title")}</Heading>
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
            {!isPending && (isUnsaved || create.isError) && (
              <Failure key={submittedAt}>
                {isUnsaved
                  ? text("unsaved")
                  : isGone
                    ? text("gone")
                    : errorText(create.error)}
              </Failure>
            )}
            <div className="flex flex-col gap-y-1">
              <Label htmlFor={`${id}-channel`} size="small" weight="plus">
                {text("channel")}
              </Label>
              <Select
                // With `undefined`, it would go on showing one that is gone.
                value={channel?.id ?? ""}
                onValueChange={setChosenId}
                disabled={isPending}
              >
                <Select.Trigger id={`${id}-channel`}>
                  <Select.Value placeholder={text("choose")} />
                </Select.Trigger>
                <Select.Content className="sfs-options">
                  {options.map(({ id, name, hasOwn }) => (
                    <Select.Item key={id} value={id} disabled={hasOwn}>
                      {hasOwn ? text("hasOwn", { name }) : name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            <div className="flex flex-col gap-y-2">
              <span id={`${id}-start`} className="txt-compact-small-plus">
                {text("start")}
              </span>
              <RadioGroup
                aria-labelledby={`${id}-start`}
                value={start}
                // Of the two options that are there.
                onValueChange={(value) => setStart(value as Start)}
                disabled={isPending}
              >
                <RadioGroup.ChoiceBox
                  className="sfs-choice"
                  value={"copy" satisfies Start}
                  disabled={isPending || !hasDefault}
                  label={text("copy")}
                  description={text(hasDefault ? "copyText" : "copyNothing")}
                />
                <RadioGroup.ChoiceBox
                  className="sfs-choice"
                  value={"empty" satisfies Start}
                  label={text("empty")}
                  description={text("emptyText")}
                />
              </RadioGroup>
            </div>
            <div className="sfs-tip bg-ui-bg-subtle txt-compact-small text-ui-fg-subtle rounded-lg border">
              <span aria-hidden className="sfs-edits-bar" />
              <p className="sfs-notice-text">
                <strong className="font-medium text-ui-fg-base">
                  {text("onlyOwn")}
                </strong>{" "}
                {text("onlyOwnText")}
              </p>
            </div>
            <p className="sfs-hint text-ui-fg-muted">{text("notYet")}</p>
          </Drawer.Body>
          <Drawer.Footer>
            <Drawer.Close asChild>
              <Button
                type="button"
                size="small"
                variant="secondary"
                disabled={isPending}
              >
                {t("storefrontStudio.dialog.cancel")}
              </Button>
            </Drawer.Close>
            <Button
              type="submit"
              size="small"
              disabled={!channel}
              isLoading={isPending}
            >
              {text("create")}
            </Button>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  )
}
