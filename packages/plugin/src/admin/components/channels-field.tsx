import {
  Button,
  Checkbox,
  Label,
  RadioGroup,
  Skeleton,
  Text,
} from "@medusajs/ui"
import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { useSalesChannels } from "../lib/api/sales-channels"
import { useTypeTexts } from "../lib/texts/type-texts"
import { useContentErrorText } from "../lib/texts/use-content-error-text"
import { useErrorText } from "../lib/texts/use-error-text"
import { ErrorHint } from "./form-field"
import { SettingsSection } from "./settings-section"

type Place = "all" | "some"

/**
 * Chooses the sales channels of an entry: all of them, which is `null`, or some.
 * With one sales channel there is nothing to choose, unless the draft names any.
 */
export const ChannelsField = ({
  ids,
  error,
  onChange,
}: {
  ids: string[] | null
  error: ContentError | undefined
  onChange: (ids: string[] | null) => void
}) => {
  const { t } = useTranslation()
  const requestErrorText = useErrorText()
  const errorText = useContentErrorText([error])
  const channels = useSalesChannels()
  const about = useTypeTexts()
  const id = useId()
  /** What was ticked, for when "all" was only tried out. */
  const lastIds = useRef<string[]>([])
  // Then it stays, also when "all" is chosen.
  const [namedAny] = useState(ids !== null)

  if (channels.data && channels.data.length <= 1 && !namedAny) {
    return null
  }

  const choose = (place: Place) => {
    if (place === "all") {
      lastIds.current = ids ?? []
      onChange(null)
    } else {
      onChange(lastIds.current)
    }
  }
  const tick = (channelId: string, isTicked: boolean) => {
    const others = (ids ?? []).filter((id) => id !== channelId)
    onChange(isTicked ? [...others, channelId] : others)
  }

  return (
    <SettingsSection
      id={id}
      title={t("storefrontStudio.editor.channels.title")}
      data-path="sales_channel_ids"
      aria-describedby={error && `${id}-error`}
    >
      {channels.data ? (
        <>
          <RadioGroup
            aria-labelledby={id}
            value={ids ? "some" : "all"}
            // Of the two options that are there.
            onValueChange={(place) => choose(place as Place)}
          >
            <RadioGroup.ChoiceBox
              className="sfs-choice"
              value={"all" satisfies Place}
              label={t("storefrontStudio.editor.channels.all")}
              description={t("storefrontStudio.editor.channels.allText")}
            />
            <RadioGroup.ChoiceBox
              className="sfs-choice"
              value={"some" satisfies Place}
              label={t("storefrontStudio.editor.channels.some")}
              description={t(
                "storefrontStudio.editor.channels.someText",
                about
              )}
            />
          </RadioGroup>
          {ids && (
            <ChannelList channels={channels.data} ids={ids} onTick={tick} />
          )}
        </>
      ) : channels.isError ? (
        <div className="flex flex-col items-start gap-y-2">
          <Text size="small" role="alert">
            {t("storefrontStudio.channels.error")}.{" "}
            {requestErrorText(channels.error)}
          </Text>
          <Button
            type="button"
            size="small"
            variant="secondary"
            isLoading={channels.isFetching}
            onClick={() => void channels.refetch()}
          >
            {t("storefrontStudio.list.tryAgain")}
          </Button>
        </div>
      ) : (
        <div role="status">
          <span className="sr-only">
            {t("storefrontStudio.editor.channels.loading")}
          </span>
          <Skeleton style={{ height: 128 }} />
        </div>
      )}
      {error && <ErrorHint id={`${id}-error`}>{errorText(error)}</ErrorHint>}
    </SettingsSection>
  )
}

const ChannelList = ({
  channels,
  ids,
  onTick,
}: {
  channels: { id: string; name: string }[]
  ids: string[]
  onTick: (channelId: string, isTicked: boolean) => void
}) => {
  const { t } = useTranslation()
  const listId = useId()
  const options = [
    ...channels.map((channel) => ({ ...channel, isDeleted: false })),
    // Deleted in Medusa. Shown, so that it can be taken out.
    ...ids
      .filter((id) => !channels.some((channel) => channel.id === id))
      .map((id) => ({
        id,
        name: t("storefrontStudio.channels.deleted"),
        isDeleted: true,
      })),
  ]

  return (
    <div className="flex flex-col rounded-lg bg-ui-bg-component shadow-elevation-card-rest">
      {options.map(({ id, name, isDeleted }, index) => {
        const optionId = `${listId}-${id}`
        return (
          <div
            key={id}
            className={`sfs-channel flex items-start${index > 0 ? " border-t" : ""}`}
          >
            <Checkbox
              id={optionId}
              className="shrink-0"
              aria-describedby={isDeleted ? `${optionId}-text` : undefined}
              checked={ids.includes(id)}
              onCheckedChange={(isTicked) => onTick(id, isTicked === true)}
            />
            <div className="flex flex-col">
              <Label htmlFor={optionId} size="small" weight="plus">
                {name}
              </Label>
              {isDeleted && (
                <span
                  id={`${optionId}-text`}
                  className="sfs-hint text-ui-fg-muted"
                >
                  {t("storefrontStudio.editor.channels.deletedText")}
                </span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
