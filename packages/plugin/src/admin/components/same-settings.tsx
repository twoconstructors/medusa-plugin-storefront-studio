import { use, useId } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription, FieldDescription } from "../../definitions"
import { useChannelNames } from "../lib/channel-names"
import { useDefinitionTexts } from "../lib/texts/definitions"
import { ownFieldPath, type EditedContent } from "../lib/draft/draft-parts"
import type { Place } from "../lib/draft/places"
import { ReadOnlyContext } from "../lib/read-only"
import { useSalesChannels } from "../lib/api/sales-channels"
import { useReadable } from "../lib/texts/use-readable"
import { SettingsSection } from "./settings-section"

/** In the settings of a language: what only the original has, and the way there. */
export const SameSettings = ({
  content: { fields, sales_channel_ids: ids },
  definition,
  searchFields,
  onGoTo,
}: {
  content: EditedContent
  definition: DefinitionDescription
  /** Those of the type that are under Settings. */
  searchFields: FieldDescription[]
  onGoTo: (place: Place) => void
}) => {
  const { t } = useTranslation()
  const id = useId()
  const isReadOnly = use(ReadOnlyContext)
  const channels = useSalesChannels()
  const channelNames = useChannelNames(ids)
  const { fieldLabelOf } = useDefinitionTexts("content_types")
  const same = searchFields.filter(({ translatable }) => !translatable)
  const { textOf } = useReadable(same.map(({ name }) => fields[name]))

  const text = (key: string, values = {}) =>
    t(`storefrontStudio.editor.same.${key}`, values)
  // As `ChannelsField` has it: with only one, there is nothing to choose.
  const hasChannels =
    ids !== null || channels.isError || (channels.data?.length ?? 0) > 1
  const settings: { place: Place; label: string; value: string }[] = [
    ...(hasChannels
      ? [
          {
            place: { path: "sales_channel_ids" },
            label: t("storefrontStudio.editor.channels.title"),
            value:
              ids === null
                ? text("allChannels")
                : ids.length === 0
                  ? text("none")
                  : channelNames,
          },
        ]
      : []),
    ...same.map((field) => {
      const value = fields[field.name]
      return {
        place: { path: ownFieldPath(field.name), field, definition },
        label: fieldLabelOf(definition.type, field),
        value:
          field.kind === "boolean"
            ? text(value === true ? "yes" : "no")
            : textOf(value) || text("none"),
      }
    }),
  ]
  const [first] = settings
  if (!first) {
    return null
  }

  return (
    <SettingsSection id={id} title={text("title")}>
      <p className="txt-compact-small text-ui-fg-subtle sfs-same-settings">
        {settings
          .map(({ label, value }) => text("setting", { label, value }))
          .join(" ")}
        {/* Nobody can change it there who may not change it here. */}
        {!isReadOnly && (
          <>
            {" "}
            <button
              type="button"
              className="rounded-md text-ui-fg-interactive outline-hidden focus-visible:shadow-borders-focus"
              onClick={() => onGoTo(first.place)}
            >
              {text("change", { count: settings.length })}
            </button>
          </>
        )}
      </p>
    </SettingsSection>
  )
}
