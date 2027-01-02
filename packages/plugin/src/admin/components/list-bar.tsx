import { DescendingSorting } from "@medusajs/icons"
import { DropdownMenu, IconButton, Input } from "@medusajs/ui"
import { useEffect, useEffectEvent, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigation } from "react-router-dom"
import type {
  Edit,
  ListFilter,
  ListOrder,
  ListQuery,
} from "../lib/hooks/use-list-query"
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
      <Search list={list} />
      <Sort orders={orders} order={list.order} onSort={list.setOrder} />
    </div>
  </div>
)

const Search = ({
  list: { search, latestSearch, setSearch },
}: {
  list: ListQuery
}) => {
  const { t } = useTranslation()
  const [text, setText] = useState(search)
  /** What the address has. */
  const sent = useRef(search)

  // The address changed by itself, such as by going back. `search` does not
  // always tell: it can be late, and going back at once leaves it as it was.
  const follow = useEffectEvent(() => {
    const latest = latestSearch()
    if (latest !== sent.current) {
      sent.current = latest
      setText(latest)
    }
  })
  useEffect(() => follow())

  // A search would call off the way to another page, which is still loading.
  const isLeaving = useNavigation().state !== "idle"
  const send = useEffectEvent((text: string) => {
    sent.current = text
    setSearch(text)
  })
  useEffect(() => {
    if (text === sent.current || isLeaving) {
      return
    }
    const timer = setTimeout(() => send(text), SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [text, isLeaving])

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
  onSort: (edit: Edit) => void
}) => {
  const { t } = useTranslation()
  const { sign, key } = readOrder(order)

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <IconButton size="small" aria-label={t("storefrontStudio.list.sort")}>
          <DescendingSorting />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content className="sfs-dropdown" align="end">
        <DropdownMenu.RadioGroup
          value={key}
          onValueChange={(next) =>
            onSort((order) => readOrder(order).sign + next)
          }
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
          onValueChange={(next) =>
            onSort((order) => next + readOrder(order).key)
          }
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

const readOrder = (order: string) => {
  const sign = order.startsWith("-") ? "-" : ""
  return { sign, key: order.slice(sign.length) }
}

/** To choose the field and the direction in one go. */
const stayOpen = (event: Event) => event.preventDefault()
