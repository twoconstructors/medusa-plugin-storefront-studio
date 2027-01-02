import { CheckMini, TrianglesMini } from "@medusajs/icons"
import { clx, Drawer, Select, Text } from "@medusajs/ui"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { NavLink, useLocation, useNavigate } from "react-router-dom"
import type { SectionGroup } from "../lib/sections"
import { useEscapeOnTop } from "../lib/hooks/use-escape-on-top"
import { useSectionGroups } from "../lib/hooks/use-section-groups"
import { StudioStyles } from "./studio-styles"

/** Around the screen of every section: our own menu, and the section beside it. */
export const StorefrontLayout = ({ children }: { children: ReactNode }) => {
  useEscapeOnTop()
  return (
    <div className="sfs-screen">
      <StudioStyles />
      <div className="sfs-layout">
        <SectionMenu />
        <SectionSelector />
        <SectionSheet />
        <div className="sfs-content">{children}</div>
      </div>
    </div>
  )
}

const SectionMenu = () => {
  const { t } = useTranslation()
  const { groups: sectionGroups } = useSectionGroups()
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
            {group.label}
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
                {label}
              </Text>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

const useCurrentSection = (sectionGroups: SectionGroup[]) => {
  const { pathname } = useLocation()
  return sectionGroups
    .flatMap(({ sections }) => sections)
    .find(({ path }) => pathname === path || pathname.startsWith(`${path}/`))
}

/** The menu where there is no room for one, such as on a small laptop. */
const SectionSelector = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { groups: sectionGroups } = useSectionGroups()
  const current = useCurrentSection(sectionGroups)

  return (
    <div className="sfs-selector">
      <Select value={current?.path} onValueChange={(path) => void navigate(path)}>
        <Select.Trigger aria-label={t("storefrontStudio.menu.selector")}>
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {sectionGroups.map((group) => (
            <Select.Group key={group.label}>
              <Select.Label>{group.label}</Select.Label>
              {group.sections.map(({ label, path }) => (
                <Select.Item key={path} value={path}>
                  {label}
                </Select.Item>
              ))}
            </Select.Group>
          ))}
        </Select.Content>
      </Select>
    </div>
  )
}

/** Of the three menus, the stylesheet shows the one that there is room for. */
const isShown = (element: HTMLElement) => element.offsetWidth > 0

/** The menu on a phone: a button, and a sheet from below, which a finger reaches. */
const SectionSheet = () => {
  const { t } = useTranslation()
  const [isOpen, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const { groups: sectionGroups } = useSectionGroups()
  const current = useCurrentSection(sectionGroups)
  const name = current?.label ?? ""

  // It does not outlast what it was opened on: when someone goes back, or when
  // there is room for another menu, such as on a phone that is turned.
  useEffect(() => {
    if (!isOpen || !button.current) {
      return
    }
    const close = () => setOpen(false)
    const sizes = new ResizeObserver(
      () => button.current && !isShown(button.current) && close()
    )
    sizes.observe(button.current)
    window.addEventListener("popstate", close)
    return () => {
      sizes.disconnect()
      window.removeEventListener("popstate", close)
    }
  }, [isOpen])

  return (
    <Drawer open={isOpen} onOpenChange={setOpen}>
      <Drawer.Trigger
        ref={button}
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
          const link =
            sheet.current?.querySelector<HTMLElement>("[aria-current]") ??
            sheet.current?.querySelector("a")
          link?.focus()
        }}
        onCloseAutoFocus={(event) => {
          if (!button.current || isShown(button.current)) {
            return
          }
          // The button is gone, so the focus goes to the menu in its place.
          event.preventDefault()
          const others = button.current.parentElement?.querySelectorAll<HTMLElement>(
            ".sfs-selector button, .sfs-menu [aria-current]"
          )
          Array.from(others ?? [])
            .find(isShown)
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
              {group.label}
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
                    {label}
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
