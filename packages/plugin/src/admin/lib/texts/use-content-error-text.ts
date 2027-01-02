import { useTranslation } from "react-i18next"
import type { ContentError, FieldKind } from "../../../definitions"
import { isReference } from "../references"
import { useSalesChannels } from "../api/sales-channels"
import { useCodeText } from "./use-error-text"

/** Where an error is, as far as its text needs it. */
type ErrorPlace = {
  /** The field's label. */
  label?: string
  kind?: FieldKind
  /** What to call the block, for a text that stands away from it. */
  block?: string
  /** Whether another sentence follows, so that this one needs its full stop. */
  isSentence?: boolean
}

/**
 * For the middle of a sentence, but "SEO title" stays as it is. Give the text
 * the label too, for a language such as German that does not change it.
 */
export const inSentence = (label: string) =>
  /^\p{Lu}\p{Lu}/u.test(label)
    ? label
    : label.charAt(0).toLowerCase() + label.slice(1)

/**
 * What to tell about a value that the server refused, or that it warned of. A
 * field that is empty is named, and so is the page that has an address already.
 * The sales channels, images, products and collections have texts of their own,
 * because they are chosen and not typed. `errors` are those that the text is wanted
 * of.
 */
export const useContentErrorText = (errors: (ContentError | undefined)[]) => {
  const { t, i18n } = useTranslation()
  const codeText = useCodeText()
  const channels = useSalesChannels({
    enabled: errors.some((error) => error?.used_by?.sales_channel_ids?.length),
  })

  const addText = ({ label = "", kind, block }: ErrorPlace) =>
    t(`storefrontStudio.errors.add.${block === undefined ? "field" : "inBlock"}`, {
      block,
      field: inSentence(label),
      label,
      // Other languages can leave out what only English needs.
      context:
        kind === "rich_text" || /^text$/i.test(label)
          ? "text"
          : /^[aeiou]/i.test(label)
            ? "vowel"
            : undefined,
    })

  return (error: ContentError, place: ErrorPlace = {}): string => {
    const { path, code, used_by } = error
    const channelsKey = `storefrontStudio.errors.channels.${code}`
    if (path === "sales_channel_ids" && i18n.exists(channelsKey)) {
      return t(channelsKey)
    }
    const imageKey = `storefrontStudio.errors.images.${code}`
    if (place.kind === "image" && i18n.exists(imageKey)) {
      return t(imageKey)
    }
    const referenceKey = `storefrontStudio.errors.${place.kind}.${code}`
    if (
      place.kind &&
      (isReference(place.kind) || place.kind === "link") &&
      i18n.exists(referenceKey)
    ) {
      return t(referenceKey, {
        block: place.block,
        context: place.block === undefined ? undefined : "inBlock",
      })
    }
    if (code === "required" && place.label) {
      return addText(place)
    }
    if (code === "incomplete_group" && place.label) {
      return t("storefrontStudio.errors.add.both", { add: addText(place) })
    }
    if (code === "slug_in_use" && used_by) {
      const { title, sales_channel_ids } = used_by
      const context = place.isSentence ? "sentence" : undefined
      const names = channels.data
        ?.filter(({ id }) => sales_channel_ids?.includes(id))
        .map(({ name }) => name)
      return names?.length
        ? t("storefrontStudio.errors.usedIn", {
            title,
            channels: names.join(", "),
            context,
          })
        : t("storefrontStudio.errors.used", { title, context })
    }
    return codeText(error)
  }
}
