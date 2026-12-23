import { DescendingSorting } from "@medusajs/icons"
import { DropdownMenu, IconButton, Input } from "@medusajs/ui"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { ListFilter, ListOrder, ListQuery } from "../lib/use-list-query"
import { ListFilters } from "./list-filters"

/** How long a pause in typing starts the search, in milliseconds. */
const SEARCH_DELAY = 300

/**
 * The bar above every list, placed as on Medusa's Products and Orders: filters
 * on the left, search and sorting on the right. All of it is in the address.
 */
export const ListBar = ({
  list,
  filters,
  orders,
}: {
  list: ListQuery
  filters: ListFilter[]
  orders: ListOrder[]
}) => (
  <div className="sfs-list-bar border-t">
    <ListFilters list={list} filters={filters} />
    <div className="flex shrink-0 items-center gap-x-2">
      <Search search={list.search} onSearch={list.setSearch} />
      <Sort orders={orders} order={list.order} onSort={list.setOrder} />
    </div>
  </div>
)

const Search = ({
  search,
  onSearch,
}: {
  search: string
  onSearch: (text: string) => void
}) => {
  const { t } = useTranslation()
  const [text, setText] = useState(search)
  /** What the address has, or is about to have. */
  const sent = useRef(search)

  // The address changed by itself, such as by going back.
  useEffect(() => {
    if (search !== sent.current) {
      sent.current = search
      setText(search)
    }
  }, [search])

  // The newest one, or a filter chosen during the pause would be lost.
  const send = useRef(onSearch)
  useEffect(() => {
    send.current = onSearch
  })
  useEffect(() => {
    if (text === sent.current) {
      return
    }
    const timer = setTimeout(() => {
      sent.current = text
      send.current(text)
    }, SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [text])

  return (
    <div className="sfs-search">
      <Input
        type="search"
        size="small"
        autoComplete="off"
        aria-label={t("storefrontStudio.list.search")}
        placeholder={t("storefrontStudio.list.search")}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </div>
  )
}

const Sort = ({
  orders,
  order,
  onSort,
}: {
  orders: ListOrder[]
  order: string
  onSort: (order: string) => void
}) => {
  const { t } = useTranslation()
  const sign = order.startsWith("-") ? "-" : ""
  const key = order.slice(sign.length)

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <IconButton size="small" aria-label={t("storefrontStudio.list.sort")}>
          <DescendingSorting />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.RadioGroup
          value={key}
          onValueChange={(next) => onSort(sign + next)}
        >
          {orders.map(({ key, label }) => (
            <DropdownMenu.RadioItem key={key} value={key} onSelect={stayOpen}>
              {label}
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
        <DropdownMenu.Separator />
        <DropdownMenu.RadioGroup
          value={sign}
          onValueChange={(next) => onSort(next + key)}
        >
          <DropdownMenu.RadioItem value="" onSelect={stayOpen}>
            {t("storefrontStudio.list.ascending")}
            <DropdownMenu.Hint>
              {t("storefrontStudio.list.ascendingHint")}
            </DropdownMenu.Hint>
          </DropdownMenu.RadioItem>
          <DropdownMenu.RadioItem value="-" onSelect={stayOpen}>
            {t("storefrontStudio.list.descending")}
            <DropdownMenu.Hint>
              {t("storefrontStudio.list.descendingHint")}
            </DropdownMenu.Hint>
          </DropdownMenu.RadioItem>
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}

/** To choose the field and the direction in one go. */
const stayOpen = (event: Event) => event.preventDefault()
