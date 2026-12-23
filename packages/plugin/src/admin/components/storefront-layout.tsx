import { clx, Select, Text } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { NavLink, useLocation, useNavigate } from "react-router-dom"
import { sectionGroups } from "../lib/sections"
import styles from "./storefront.css?inline"

/** Around the screen of every section: our own menu, and the section beside it. */
export const StorefrontLayout = ({ children }: { children: ReactNode }) => (
  <div className="sfs-screen">
    <style href="storefront-studio" precedence="default">
      {styles}
    </style>
    <div className="sfs-layout">
      <SectionMenu />
      <SectionSelector />
      <div className="sfs-content">{children}</div>
    </div>
  </div>
)

const SectionMenu = () => {
  const { t } = useTranslation()
  return (
    <nav className="sfs-menu" aria-label={t("storefrontStudio.menu.title")}>
      {sectionGroups.map((group) => (
        <div key={group.label}>
          <Text
            size="xsmall"
            weight="plus"
            leading="compact"
            className="text-ui-fg-muted px-2 py-1.5"
          >
            {t(group.label)}
          </Text>
          {group.sections.map(({ label, path, Icon }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) =>
                clx(
                  "text-ui-fg-subtle transition-fg hover:bg-ui-bg-subtle-hover flex items-center gap-x-2 rounded-md px-2 py-1 outline-hidden focus-visible:shadow-borders-focus",
                  isActive &&
                    "bg-ui-bg-base shadow-elevation-card-rest text-ui-fg-base hover:bg-ui-bg-base"
                )
              }
            >
              <Icon />
              <Text size="small" weight="plus" leading="compact">
                {t(label)}
              </Text>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

/** The menu where there is no room for one, such as on a phone. */
const SectionSelector = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const current = sectionGroups
    .flatMap(({ sections }) => sections)
    .find(({ path }) => pathname === path || pathname.startsWith(`${path}/`))

  return (
    <div className="sfs-selector">
      <Select value={current?.path} onValueChange={(path) => navigate(path)}>
        <Select.Trigger aria-label={t("storefrontStudio.menu.selector")}>
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {sectionGroups.map((group) => (
            <Select.Group key={group.label}>
              <Select.Label>{t(group.label)}</Select.Label>
              {group.sections.map(({ label, path }) => (
                <Select.Item key={path} value={path}>
                  {t(label)}
                </Select.Item>
              ))}
            </Select.Group>
          ))}
        </Select.Content>
      </Select>
    </div>
  )
}
