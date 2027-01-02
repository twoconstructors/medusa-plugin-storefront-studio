import { useParams } from "react-router-dom"
import { useMenus, useMenuTitle } from "../lib/api/menus"

/** The name of the menu that is open, for the breadcrumb. */
export const MenuTitle = () => {
  const { id } = useParams()
  const { menus } = useMenus()
  const menuTitle = useMenuTitle()
  const menu = menus?.find((menu) => menu.id === id)
  return <>{menu ? menuTitle(menu.title) : "…"}</>
}
