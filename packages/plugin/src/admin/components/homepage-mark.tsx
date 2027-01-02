import { House } from "@medusajs/icons"
import { Badge, Tooltip } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { ListedEntry } from "../lib/api/entries"
import { isHomepage } from "../lib/api/homepages"
import type { SalesChannel } from "../lib/api/sales-channels"

/**
 * Beside the title of a homepage: a house that says where, or on a phone, which
 * has no tooltips, a badge. `channels` is missing when they could not be loaded.
 */
export const HomepageMark = ({
  placements,
  channels,
}: {
  placements: ListedEntry["placements"]
  channels: SalesChannel[] | undefined
}) => {
  const { t } = useTranslation()
  const homepages = placements.filter(isHomepage)
  if (homepages.length === 0) {
    return null
  }

  const ids = homepages.flatMap(({ sales_channel_id }) => sales_channel_id ?? [])
  const names = channels
    ? ids
        .map(
          (id) =>
            channels.find((channel) => channel.id === id)?.name ??
            t("storefrontStudio.channels.deleted")
        )
        .join(", ")
    : t("storefrontStudio.channels.number", { count: ids.length })
  const isDefault = ids.length < homepages.length
  const text =
    ids.length === 0
      ? t("storefrontStudio.pages.homepage.default")
      : t(
          isDefault
            ? "storefrontStudio.pages.homepage.defaultAndFor"
            : "storefrontStudio.pages.homepage.for",
          { names }
        )

  return (
    <>
      <div className="sfs-wide shrink-0">
        <Tooltip content={text} sideOffset={6} className="text-ui-fg-base">
          <div
            role="img"
            aria-label={text}
            tabIndex={0}
            className="sfs-house rounded-md outline-hidden focus-visible:shadow-borders-focus"
          >
            <House />
          </div>
        </Tooltip>
      </div>
      <div className="sfs-narrow">
        <Badge size="2xsmall" color="blue" className="sfs-homepage-badge">
          <House />
          {ids.length === 0 ? t("storefrontStudio.pages.homepage.badge") : text}
        </Badge>
      </div>
    </>
  )
}
