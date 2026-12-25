import { CheckMini, TrianglesMini } from "@medusajs/icons"
import { clx, Drawer, Select, Text } from "@medusajs/ui"
import { useRef, useState, type ReactNode } from "react"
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
      <SectionSheet />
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
            className="text-ui-fg-muted px-2 py-1"
          >
            {t(group.label)}
          </Text>
          {group.sections.map(({ label, path }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) =>
                clx(
                  "text-ui-fg-subtle transition-fg hover:bg-ui-bg-subtle-hover flex items-center rounded-md px-2 py-1 outline-hidden focus-visible:shadow-borders-focus",
                  isActive &&
                    "bg-ui-bg-base shadow-elevation-card-rest text-ui-fg-base hover:bg-ui-bg-base"
                )
              }
            >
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

const useCurrentSection = () => {
  const { pathname } = useLocation()
  return sectionGroups
    .flatMap(({ sections }) => sections)
    .find(({ path }) => pathname === path || pathname.startsWith(`${path}/`))
}

/** The menu where there is no room for one, such as on a small laptop. */
const SectionSelector = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const current = useCurrentSection()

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

/** The menu on a phone: a button, and a sheet from below, which a finger reaches. */
const SectionSheet = () => {
  const { t } = useTranslation()
  const [isOpen, setOpen] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const current = useCurrentSection()
  const name = current ? t(current.label) : ""

  return (
    <Drawer open={isOpen} onOpenChange={setOpen}>
      <Drawer.Trigger
        type="button"
        aria-label={t("storefrontStudio.menu.chosen", { name })}
        className="sfs-section-button rounded-lg bg-ui-button-neutral text-ui-fg-base shadow-buttons-neutral outline-hidden focus-visible:shadow-buttons-neutral-focus"
      >
        {name}
        <TrianglesMini aria-hidden className="text-ui-fg-muted" />
      </Drawer.Trigger>
      <Drawer.Content
        ref={sheet}
        className="sfs-sheet"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          sheet.current
            ?.querySelector<HTMLElement>("[aria-current], a")
            ?.focus()
        }}
      >
        <Drawer.Title className="sr-only">
          {t("storefrontStudio.menu.sections")}
        </Drawer.Title>
        {sectionGroups.map((group) => (
          <div key={group.label}>
            <Text
              size="xsmall"
              weight="plus"
              leading="compact"
              className="sfs-sheet-label text-ui-fg-muted"
            >
              {t(group.label)}
            </Text>
            {group.sections.map(({ label, path }) => (
              <NavLink
                key={path}
                to={path}
                className="text-ui-fg-base outline-hidden"
                onClick={() => setOpen(false)}
              >
                {({ isActive }) => (
                  <>
                    {t(label)}
                    {isActive && <CheckMini aria-hidden />}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </Drawer.Content>
    </Drawer>
  )
}
