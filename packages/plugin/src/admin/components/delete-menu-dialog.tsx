import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { deleteForGood } from "../lib/api/entries"
import { menuAt, useMenuTitle, type KnownMenu, type Menus } from "../lib/api/menus"
import { touched } from "../lib/api/query-keys"
import { isChannelGone } from "../lib/api/sales-channels"
import { ConfirmByNameDialog, type DialogProps } from "./confirm-dialog"

/** Asks before a menu is deleted, and says what storefronts have in its place then. */
export const DeleteMenuDialog = ({
  known,
  menu,
  change = () => deleteForGood(menu),
  ...props
}: DialogProps & {
  known: Menus
  menu: KnownMenu
  /** Deletes it, where more has to be done. */
  change?: () => Promise<unknown>
}) => {
  const { t } = useTranslation()
  const menuTitle = useMenuTitle()
  const { place, channelId, isLive } = menu
  const title = menuTitle(menu.title)
  const ofAll = menuAt(known.menus ?? [], place, null)

  const outcome = !isLive
    ? "neverLive"
    : channelId === null
      ? "default"
      : isChannelGone(known.channels, channelId)
        ? "nobody"
        : !known.menus
          ? "unknown"
          : ofAll?.isLive
            ? "takesOver"
            : "noDefault"
  const text = (key: string) =>
    t(`storefrontStudio.menus.delete.${key}`, {
      title,
      place: known.placeName(place),
      channel: known.userName(channelId),
      other: ofAll && menuTitle(ofAll.title),
    })

  return (
    <ConfirmByNameDialog
      {...props}
      touches={touched.content}
      name={title}
      title={text("title")}
      description={
        <>
          <p>{text(outcome)}</p>
          <p>{text("forGood")}</p>
        </>
      }
      action={text("confirm")}
      change={change}
      onDone={() => toast.success(text("done"))}
    />
  )
}
