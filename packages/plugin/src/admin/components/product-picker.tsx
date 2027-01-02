import { Photo } from "@medusajs/icons"
import {
  Button,
  Checkbox,
  Drawer,
  Heading,
  Skeleton,
  StatusBadge,
  Text,
} from "@medusajs/ui"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { MAX_PRODUCTS } from "../../definitions/fields"
import {
  PRODUCT_STATUSES,
  useProducts,
  type ListedProduct,
} from "../lib/api/products"
import { useSalesChannels } from "../lib/api/sales-channels"
import {
  useDialogListQuery,
  type ListFilter,
  type ListOrder,
  type ListQuery,
} from "../lib/hooks/use-list-query"
import { asShown, usePageTitle } from "../lib/texts/use-page-title"
import { focusField } from "./form-field"
import { ListBar } from "./list-bar"
import {
  ListFailure,
  ListPagination,
  NoMatches,
  useLastPage,
} from "./list-parts"

const PAGE_SIZE = 10

/**
 * Medusa's products over the editor, to choose some for a field. Those that are
 * ticked go after the ones that are chosen already, in the order of the ticks.
 */
export const ProductPicker = ({
  fieldPath,
  current,
  onSave,
  onClose,
}: {
  /** Of the field that opened it, which gets the focus again. */
  fieldPath: string
  /** The ids that the field has. */
  current: string[]
  onSave: (products: string[]) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const { filters, ...options } = useProductListOptions()
  const list = useDialogListQuery({
    ...options,
    filters,
    defaultOrder: "title",
    pageSize: PAGE_SIZE,
  })
  /** Also those that the list does not show now, or never does. */
  const [chosen, setChosen] = useState(current)
  const isFull = chosen.length >= MAX_PRODUCTS
  const fullId = useId()

  return (
    <Drawer open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Drawer.Content
        className="sfs-side-drawer sfs-product-picker"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget
              .querySelector<HTMLElement>("input[type=search]")
              ?.focus()
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          focusField(fieldPath)
        }}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">
              {t("storefrontStudio.editor.products.choose")}
            </Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="sfs-drawer-body">
          <ListBar list={list} filters={filters} orders={options.orders} />
          <ProductList
            list={list}
            chosen={chosen}
            fullId={isFull ? fullId : undefined}
            onTick={(product, isTicked) =>
              setChosen((chosen) => {
                const others = chosen.filter((id) => id !== product)
                return isTicked ? [...others, product] : others
              })
            }
          />
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            {t("storefrontStudio.editor.products.hidden")}
          </Text>
        </Drawer.Body>
        <Drawer.Footer>
          <div role="status" className="sfs-chosen-count text-ui-fg-subtle">
            <Text size="small" leading="compact">
              {t("storefrontStudio.editor.products.chosen", {
                count: chosen.length,
              })}
            </Text>
            {isFull && (
              <span id={fullId} className="sfs-hint text-ui-fg-muted">
                {t("storefrontStudio.editor.items.full", {
                  count: MAX_PRODUCTS,
                })}
              </span>
            )}
          </div>
          <Button
            type="button"
            size="small"
            variant="secondary"
            onClick={onClose}
          >
            {t("storefrontStudio.dialog.cancel")}
          </Button>
          <Button type="button" size="small" onClick={() => onSave(chosen)}>
            {t("storefrontStudio.editor.products.save")}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

/** What the products can be narrowed and sorted by. */
const useProductListOptions = () => {
  const { t } = useTranslation()
  const channels = useSalesChannels().data
  const text = (key: string) => t(`storefrontStudio.editor.products.${key}`)
  const orders: ListOrder[] = [
    { key: "title", label: text("title") },
    { key: "created_at", label: text("created") },
  ]
  const filters: ListFilter[] = [
    {
      key: "status",
      label: text("status"),
      type: "select",
      options: PRODUCT_STATUSES.map((status) => ({
        value: status,
        label: text(`statuses.${status}`),
      })),
    },
    {
      key: "sales_channel_id",
      label: text("channel"),
      type: "select",
      options: channels?.map(({ id, name }) => ({ value: id, label: name })),
    },
    { key: "created_at", label: text("created"), type: "date" },
  ]
  return { filters, orders }
}

const ProductList = ({
  list,
  chosen,
  fullId,
  onTick,
}: {
  list: ListQuery
  chosen: string[]
  /** Of the text that no more can be chosen, if that is so. */
  fullId: string | undefined
  onTick: (product: string, isTicked: boolean) => void
}) => {
  const { t } = useTranslation()
  const products = useProducts(list.request)
  const { data, isError, isFetching, isPlaceholderData } = products
  const { lastPage, isPastEnd } = useLastPage(list, products)

  if (!data && isError) {
    return (
      <ListFailure
        text={t("storefrontStudio.editor.products.failed")}
        failed={products}
      />
    )
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  if (!data || isUnknown || isPastEnd) {
    return (
      <div role="status">
        <span className="sr-only">
          {t("storefrontStudio.editor.products.loading")}
        </span>
        <Skeleton style={{ height: 285 }} />
      </div>
    )
  }
  if (data.count === 0) {
    return list.isNarrowed ? (
      <NoMatches />
    ) : (
      <Text size="small" role="status">
        {t("storefrontStudio.editor.products.noneInStore")}
      </Text>
    )
  }
  return (
    <div
      aria-busy={isFetching}
      className="sfs-products bg-ui-bg-base shadow-elevation-card-rest rounded-lg"
    >
      <ul aria-label={t("storefrontStudio.editor.products.list")}>
        {data.products.map((product) => {
          const isTicked = chosen.includes(product.id)
          return (
            <Product
              key={product.id}
              product={product}
              isTicked={isTicked}
              fullId={isTicked ? undefined : fullId}
              onTick={(isTicked) => onTick(product.id, isTicked)}
            />
          )
        })}
      </ul>
      <ListPagination list={list} count={data.count} lastPage={lastPage} />
    </div>
  )
}

const Product = ({
  product: { title, thumbnail, status, collection },
  isTicked,
  fullId,
  onTick,
}: {
  product: ListedProduct
  isTicked: boolean
  /** Of why it cannot be ticked, if it cannot. */
  fullId: string | undefined
  onTick: (isTicked: boolean) => void
}) => {
  const { t } = useTranslation()
  const pageTitle = usePageTitle()
  const id = useId()
  const isAvailable = status === "published"
  const describedBy = [
    collection && `${id}-collection`,
    !isAvailable && `${id}-status`,
    fullId,
  ]
    .filter(Boolean)
    .join(" ")
  return (
    <li>
      {/* All of the row is ticked with a click. */}
      <label htmlFor={id} className="sfs-product" data-full={!!fullId}>
        <Checkbox
          id={id}
          className="shrink-0"
          aria-labelledby={`${id}-title`}
          aria-describedby={describedBy || undefined}
          disabled={fullId !== undefined}
          checked={isTicked}
          onCheckedChange={(isTicked) => onTick(isTicked === true)}
        />
        <span className="sfs-product-picture bg-ui-bg-component text-ui-fg-muted">
          {thumbnail ? (
            // Its title is beside it.
            <img src={thumbnail} alt="" loading="lazy" decoding="async" />
          ) : (
            <Photo aria-hidden />
          )}
        </span>
        <span className="sfs-image-text">
          <span
            id={`${id}-title`}
            className="sfs-wrap txt-compact-small-plus text-ui-fg-base"
          >
            {pageTitle(title)}
          </span>
          {collection && (
            <span
              id={`${id}-collection`}
              className="sfs-cut sfs-hint text-ui-fg-muted"
            >
              {asShown(collection.title)}
            </span>
          )}
        </span>
        {!isAvailable && (
          <StatusBadge
            id={`${id}-status`}
            className="sfs-status shrink-0"
            color={status === "rejected" ? "red" : "grey"}
          >
            {t(`storefrontStudio.editor.products.statuses.${status}`)}
          </StatusBadge>
        )}
      </label>
    </li>
  )
}
