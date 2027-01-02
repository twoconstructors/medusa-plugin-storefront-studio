import { CheckMini, EllipseMiniSolid, XMarkMini } from "@medusajs/icons"
import {
  Button,
  clx,
  DatePicker,
  DropdownMenu,
  Input,
  Popover,
  Text,
} from "@medusajs/ui"
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react"
import { useTranslation } from "react-i18next"
import {
  datePresets,
  isDateFilter,
  readDayRange,
  toDate,
  toDay,
  writeDayRange,
  type DayRange,
} from "../lib/date-filter"
import { toLocale } from "../lib/texts/use-edited-at"
import type {
  ActiveFilter,
  Edit,
  ListFilter,
  ListQuery,
} from "../lib/hooks/use-list-query"

/** The filters that are on, "Add filter" with the others, and "Clear all". */
export const ListFilters = ({
  list: { active, setFilter, clearFilters },
  filters,
}: {
  list: ListQuery
  filters: ListFilter[]
}) => {
  const { t } = useTranslation()
  /** The key of the filter whose options are shown. */
  const [open, setOpen] = useState<string>()

  // A filter that was just added has no value yet.
  const added = filters.find(
    ({ key }) =>
      key === open && !active.some(({ filter }) => filter.key === key)
  )
  const shown = added ? [...active, { filter: added, value: "" }] : active
  const available = filters.filter(
    (filter) =>
      !shown.some((chip) => chip.filter.key === filter.key) &&
      (filter.type !== "select" || filter.options)
  )

  // The keyboard's place, when what had the focus is gone.
  const addButton = useRef<HTMLButtonElement>(null)
  const needsFocus = useRef(false)
  useEffect(() => {
    if (needsFocus.current && addButton.current) {
      needsFocus.current = false
      addButton.current.focus()
    }
  })

  return (
    <div className="sfs-list-filters">
      {shown.map((chip) => {
        const { key } = chip.filter
        return (
          <FilterChip
            key={key}
            {...chip}
            isOpen={open === key}
            onOpenChange={(isOpen) =>
              setOpen((current) =>
                isOpen ? key : current === key ? undefined : current
              )
            }
            onChange={(edit) => setFilter(chip.filter, edit)}
            onRemove={() => {
              needsFocus.current = true
              setOpen(undefined)
              setFilter(chip.filter, () => "")
            }}
            onCloseWithoutValue={() => {
              if (document.activeElement === document.body) {
                addButton.current?.focus()
              }
            }}
          />
        )
      })}
      {available.length > 0 && (
        <AddFilter filters={available} buttonRef={addButton} onAdd={setOpen} />
      )}
      {active.length > 0 && (
        <button
          type="button"
          className="txt-compact-small-plus rounded-md px-2 py-1 text-ui-fg-muted transition-fg hover:text-ui-fg-subtle focus-visible:shadow-borders-focus outline-hidden"
          onClick={() => {
            needsFocus.current = true
            clearFilters()
          }}
        >
          {t("storefrontStudio.list.clearAll")}
        </button>
      )}
    </div>
  )
}

const AddFilter = ({
  filters,
  buttonRef,
  onAdd,
}: {
  filters: ListFilter[]
  buttonRef: RefObject<HTMLButtonElement | null>
  onAdd: (key: string) => void
}) => {
  const { t } = useTranslation()
  const chosen = useRef<string>(undefined)

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <Button ref={buttonRef} size="small" variant="secondary">
          {t("storefrontStudio.list.addFilter")}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        className="sfs-dropdown"
        align="start"
        // As wide as the options that follow it.
        style={{ width: 300 }}
        // The options open after the menu is gone, so that it takes no focus.
        onCloseAutoFocus={(event) => {
          if (chosen.current) {
            event.preventDefault()
            onAdd(chosen.current)
            chosen.current = undefined
          }
        }}
      >
        {filters.map(({ key, label }) => (
          <DropdownMenu.Item
            key={key}
            onSelect={() => {
              chosen.current = key
            }}
          >
            {label}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}

const FilterChip = ({
  filter,
  value,
  isOpen,
  onOpenChange,
  onChange,
  onRemove,
  onCloseWithoutValue,
}: ActiveFilter & {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onChange: (edit: Edit) => void
  onRemove: () => void
  onCloseWithoutValue: () => void
}) => {
  const { t } = useTranslation()
  const text = useValueText()({ filter, value })

  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <Popover.Anchor asChild>
        <div
          role="group"
          aria-label={filter.label}
          className="sfs-chip txt-compact-small-plus flex items-stretch overflow-hidden rounded-md bg-ui-bg-field text-ui-fg-subtle shadow-borders-base"
        >
          <span className="whitespace-nowrap px-2 py-1">{filter.label}</span>
          {value !== "" && (
            <>
              {filter.type === "select" && (
                <span className="border-l px-2 py-1 text-ui-fg-muted">
                  {t("storefrontStudio.list.is")}
                </span>
              )}
              <Popover.Trigger asChild>
                <button
                  type="button"
                  title={text}
                  className="sfs-cut border-l px-2 py-1 hover:bg-ui-bg-field-hover"
                >
                  {text}
                </button>
              </Popover.Trigger>
              <button
                type="button"
                aria-label={t("storefrontStudio.list.removeFilter", {
                  name: filter.label,
                })}
                className="flex items-center justify-center border-l p-1 text-ui-fg-muted hover:bg-ui-bg-field-hover"
                onClick={onRemove}
              >
                <XMarkMini />
              </button>
            </>
          )}
        </div>
      </Popover.Anchor>
      <Popover.Content
        aria-label={filter.label}
        collisionPadding={8}
        style={{ width: 300, maxHeight: 360, overflow: "auto" }}
        onCloseAutoFocus={(event) => {
          if (value === "") {
            event.preventDefault()
            onCloseWithoutValue()
          }
        }}
      >
        {filter.type === "select" ? (
          <SelectOptions
            options={filter.options ?? []}
            isSingle={filter.isSingle}
            search={filter.search}
            value={value}
            onChange={onChange}
          />
        ) : (
          <DateOptions value={value} onChange={onChange} />
        )}
      </Popover.Content>
    </Popover>
  )
}

/** What a chip shows as its value. */
const useValueText = () => {
  const { t, i18n } = useTranslation()
  const day = (day: string) =>
    new Intl.DateTimeFormat(toLocale(i18n.language), {
      dateStyle: "medium",
    }).format(toDate(day))

  return ({ filter, value }: ActiveFilter): string => {
    if (filter.type === "select") {
      const chosen = value.split(",")
      return (filter.options ?? [])
        .filter((option) => chosen.includes(option.value))
        .map(({ label }) => label)
        .join(", ")
    }
    const preset = datePresets.find((preset) => preset.value === value)
    if (preset) {
      return t(preset.label)
    }
    const { from, to } = readDayRange(value) ?? {}
    if (from && to) {
      return `${day(from)} - ${day(to)}`
    }
    if (from) {
      return t("storefrontStudio.list.date.since", { day: day(from) })
    }
    return to ? t("storefrontStudio.list.date.until", { day: day(to) }) : ""
  }
}

const SelectOptions = ({
  options,
  isSingle = false,
  search,
  value,
  onChange,
}: {
  options: { value: string; label: string }[]
  isSingle?: boolean
  search?: string
  value: string
  onChange: (edit: Edit) => void
}) => {
  const { t } = useTranslation()
  const [text, setText] = useState("")
  const found = options.filter(({ label }) => isFoundBy(text, label))
  return (
    <div onKeyDown={moveWithArrows}>
      {search !== undefined && (
        <div style={{ paddingBottom: 4 }}>
          <Input
            type="search"
            size="small"
            className="sfs-input"
            autoComplete="off"
            aria-label={search}
            placeholder={search}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
      )}
      {search !== undefined && (
        <p
          role="status"
          className={clx(
            found.length === 0 &&
              "txt-compact-small px-2 py-1.5 text-ui-fg-muted"
          )}
        >
          {found.length === 0 && t("storefrontStudio.list.noOption")}
        </p>
      )}
      {found.map((option) => (
        <Option
          key={option.value}
          isOn={readChosen(value).includes(option.value)}
          icon={isSingle ? <EllipseMiniSolid /> : <CheckMini />}
          onClick={() =>
            onChange((value) => {
              const chosen = readChosen(value)
              return (
                chosen.includes(option.value)
                  ? chosen.filter((one) => one !== option.value)
                  : [...(isSingle ? [] : chosen), option.value]
              ).join(",")
            })
          }
        >
          {option.label}
        </Option>
      ))}
    </div>
  )
}

/** Whether a name has what was typed in it, in any case and with any spaces around it. */
export const isFoundBy = (text: string, name: string): boolean =>
  name.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase())

const readChosen = (value: string) =>
  value.split(",").filter((one) => one !== "")

const DateOptions = ({
  value,
  onChange,
}: {
  value: string
  onChange: (edit: Edit) => void
}) => {
  const { t } = useTranslation()
  const range = readDayRange(value)
  const [isCustom, setIsCustom] = useState(range !== undefined)

  return (
    <>
      <div onKeyDown={moveWithArrows}>
        {datePresets.map((preset) => (
          <Option
            key={preset.value}
            isOn={!isCustom && preset.value === value}
            icon={<EllipseMiniSolid />}
            onClick={() => {
              setIsCustom(false)
              onChange(() => preset.value)
            }}
          >
            {t(preset.label)}
          </Option>
        ))}
        <Option
          isOn={isCustom}
          icon={<EllipseMiniSolid />}
          onClick={() => setIsCustom(true)}
        >
          {t("storefrontStudio.list.date.custom")}
        </Option>
      </div>
      {isCustom && (
        <div className="flex flex-col gap-y-2 border-t px-2 pb-3 pt-2">
          <DayInput
            label={t("storefrontStudio.list.date.from")}
            end="from"
            range={range}
            onChange={onChange}
          />
          <DayInput
            label={t("storefrontStudio.list.date.to")}
            end="to"
            range={range}
            onChange={onChange}
          />
        </div>
      )}
    </>
  )
}

const DayInput = ({
  label,
  end,
  range = {},
  onChange,
}: {
  label: string
  end: keyof DayRange
  range?: DayRange
  onChange: (edit: Edit) => void
}) => {
  const day = range[end]
  return (
    <div className="flex flex-col gap-y-1">
      <Text size="xsmall" leading="compact" weight="plus">
        {label}
      </Text>
      <DatePicker
        aria-label={label}
        value={day ? toDate(day) : null}
        minValue={end === "to" && range.from ? toDate(range.from) : undefined}
        maxValue={end === "from" && range.to ? toDate(range.to) : undefined}
        onChange={(date) =>
          onChange((value) => {
            const next = writeDayRange({
              ...readDayRange(value),
              [end]: date ? toDay(date) : undefined,
            })
            // While a year is typed, it is the year 2, then 20, then 202.
            return next === "" || isDateFilter(next) ? next : value
          })
        }
      />
    </div>
  )
}

/** One of several to choose from in a small window, with a mark when it is on. */
export const Option = ({
  isOn,
  icon,
  note,
  onClick,
  children,
}: {
  isOn: boolean
  icon: ReactNode
  /** What to know of it, on the other side. */
  note?: string
  onClick: () => void
  children: ReactNode
}) => (
  <button
    type="button"
    aria-pressed={isOn}
    className="txt-compact-small relative flex w-full cursor-pointer select-none items-center rounded-md bg-ui-bg-base px-2 py-1.5 text-ui-fg-base outline-hidden transition-colors hover:bg-ui-bg-base-hover focus-visible:bg-ui-bg-base-pressed"
    style={{ gap: 8, textAlign: "left" }}
    onClick={onClick}
  >
    <span
      className={clx("flex h-5 w-5 shrink-0 items-center justify-center", {
        invisible: !isOn,
      })}
    >
      {icon}
    </span>
    <span className="sfs-cut flex-1">{children}</span>
    {note !== undefined && (
      <span className="sfs-hint shrink-0 text-ui-fg-muted">{note}</span>
    )}
  </button>
)

/** Up and down go from option to option, beside Tab, also from a search above. */
export const moveWithArrows = (event: KeyboardEvent<HTMLElement>) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  if (!step) {
    return
  }
  event.preventDefault()
  const options = [...event.currentTarget.querySelectorAll("button")]
  const current = options.findIndex((one) => one === document.activeElement)
  // Up from what is not an option goes to the last one, as it does from the first.
  const next = Math.max(current, step > 0 ? -1 : 0) + step
  options.at(next % options.length)?.focus()
}
