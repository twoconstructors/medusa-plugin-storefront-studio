import { Photo, Tag } from "@medusajs/icons"
import { clx, Container, Heading, Table, Text } from "@medusajs/ui"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation } from "react-router-dom"
import type { EntryInList } from "../lib/api/entries"
import { useLanguages, type Language } from "../lib/api/languages"
import {
  descriptionStatuses,
  useDescribedProducts,
  type DescribedProduct,
} from "../lib/api/product-descriptions"
import { editorPath } from "../lib/sections"
import { useEditedAt } from "../lib/texts/use-edited-at"
import { isRefusal } from "../lib/texts/use-error-text"
import {
  useListQuery,
  type ListFilter,
  type ListQuery,
} from "../lib/hooks/use-list-query"
import { visibilityOfProduct } from "../lib/storefronts"
import { usePageTitle } from "../lib/texts/use-page-title"
import { useStorefronts } from "../lib/api/use-storefronts"
import { PRODUCTS_HEADING_ID } from "./entry-editor"
import { ListBar } from "./list-bar"
import {
  EmptyList,
  ListFailure,
  ListLoading,
  ListPagination,
  NoMatches,
  useLastPage,
} from "./list-parts"
import { ProductActions } from "./product-actions"
import type { RecordDialog } from "./record-actions"
import { recordDialogs } from "./record-dialogs"
import { focusRowMenu } from "./row-menu"
import { EntryStatus } from "./status-mark"
import { TranslationsMark } from "./translations-mark"

/** What a dialog is about, as the list had it when it was opened. */
type OpenDialog = {
  product: DescribedProduct
  entry: EntryInList
  dialog: RecordDialog
}

/** All of Medusa's products, with how far the rich description of each is. */
export const ProductList = () => {
  const { t } = useTranslation()
  // For the menus of the rows, which can then say at once where a product is.
  useStorefronts()
  const filters: ListFilter[] = [
    {
      key: "status",
      // A product of Medusa has a status too.
      label: t("storefrontStudio.products.columns.rich"),
      type: "select",
      options: descriptionStatuses.map((status) => ({
        value: status,
        label:
          status === "none"
            ? t("storefrontStudio.products.none")
            : t(`storefrontStudio.status.${status}`),
      })),
    },
  ]
  const orders = [
    { key: "title", label: t("storefrontStudio.products.columns.product") },
    { key: "created_at", label: t("storefrontStudio.products.created") },
  ]
  const list = useListQuery({ filters, orders, defaultOrder: "-created_at" })
  const products = useDescribedProducts(list.request)
  // Then there is nothing to search or sort.
  const isEmpty =
    products.data?.count === 0 &&
    !products.isPlaceholderData &&
    !list.isNarrowed

  // Not in the row, which can leave the list while its dialog is open.
  const [open, setOpen] = useState<OpenDialog>()
  const Dialog = open && recordDialogs[open.dialog]
  const heading = useRef<HTMLDivElement>(null)

  return (
    <Container className="p-0">
      <div className="sfs-list-header">
        <div>
          <div
            ref={heading}
            id={PRODUCTS_HEADING_ID}
            tabIndex={-1}
            className="outline-hidden"
          >
            <Heading>{t("storefrontStudio.products.title")}</Heading>
          </div>
          {!isEmpty && (
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              {t("storefrontStudio.products.text")}
            </Text>
          )}
        </div>
      </div>
      {!isEmpty && <ListBar list={list} filters={filters} orders={orders} />}
      <Products list={list} products={products} onOpen={setOpen} />
      {Dialog && (
        <Dialog
          record={{
            ...open.product,
            kind: "product",
            hidden: visibilityOfProduct(open.product).hidden,
          }}
          entry={open.entry}
          onClose={() => setOpen(undefined)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The row is gone with some filters.
            if (!focusRowMenu(open.product.id)) {
              heading.current?.focus()
            }
          }}
        />
      )}
    </Container>
  )
}

const Products = ({
  list,
  products,
  onOpen,
}: {
  list: ListQuery
  products: ReturnType<typeof useDescribedProducts>
  onOpen: (open: OpenDialog) => void
}) => {
  const { t } = useTranslation()
  const languages = useLanguages()
  const { data, error, isError, isFetching, isPlaceholderData } = products
  const { lastPage, isPastEnd } = useLastPage(list, products)

  if (!data && isError) {
    // The server names the permission that is missing, for a developer.
    const isForbidden = isRefusal(error) && error.status === 403
    return (
      <ListFailure
        text={t("storefrontStudio.products.error")}
        reason={
          isForbidden ? t("storefrontStudio.products.forbidden") : undefined
        }
        failed={products}
      />
    )
  }
  // An empty list from before says nothing about the one that is on its way.
  const isUnknown = data?.count === 0 && isPlaceholderData
  if (!data || isUnknown || isPastEnd || languages.isPending) {
    return <ListLoading text={t("storefrontStudio.products.loading")} />
  }
  if (data.count === 0) {
    return list.isNarrowed ? (
      <NoMatches />
    ) : (
      <EmptyList
        icon={Tag}
        title={t("storefrontStudio.products.empty.title")}
        text={t("storefrontStudio.products.empty.text")}
      />
    )
  }
  return (
    <div aria-busy={isFetching}>
      <div className="sfs-table-room">
        <ProductTable
          products={data.products}
          languages={languages.data?.languages}
          onOpen={onOpen}
        />
      </div>
      <ListPagination list={list} count={data.count} lastPage={lastPage} />
    </div>
  )
}

const ProductTable = ({
  products,
  languages,
  onOpen,
}: {
  products: DescribedProduct[]
  /** Missing when they could not be loaded. */
  languages: Language[] | undefined
  onOpen: (open: OpenDialog) => void
}) => {
  const { t } = useTranslation()
  // The descriptions say it too, when the languages could not be loaded.
  const hasLanguages =
    (languages !== undefined && languages.length > 0) ||
    products.some(({ entry }) => entry && entry.translation_status.length > 0)
  const column = (name: string) =>
    t(`storefrontStudio.products.columns.${name}`)

  return (
    <Table
      className={clx(
        "sfs-table sfs-product-table border-t",
        hasLanguages && "sfs-with-languages"
      )}
    >
      <Table.Header className="sfs-wide">
        <Table.Row>
          <Table.HeaderCell className="sfs-product-column">
            {column("product")}
          </Table.HeaderCell>
          <Table.HeaderCell className="sfs-plain-column">
            {column("plain")}
          </Table.HeaderCell>
          <Table.HeaderCell className="sfs-status-column">
            {column("rich")}
          </Table.HeaderCell>
          {hasLanguages && (
            <Table.HeaderCell className="sfs-translations-column">
              {column("translations")}
            </Table.HeaderCell>
          )}
          <Table.HeaderCell className="sfs-edited-column">
            {column("edited")}
          </Table.HeaderCell>
          <Table.HeaderCell className="sfs-actions-column">
            <span className="sr-only">{column("actions")}</span>
          </Table.HeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {products.map((product) => (
          <ProductRow
            key={product.id}
            product={product}
            languages={languages}
            hasLanguages={hasLanguages}
            onOpen={onOpen}
          />
        ))}
      </Table.Body>
    </Table>
  )
}

const ProductRow = ({
  product,
  languages,
  hasLanguages,
  onOpen,
}: {
  product: DescribedProduct
  languages: Language[] | undefined
  hasLanguages: boolean
  onOpen: (open: OpenDialog) => void
}) => {
  const { t } = useTranslation()
  const editedAt = useEditedAt()
  // The list stays as it is while the editor is open over it.
  const { search } = useLocation()
  const { entry, thumbnail } = product
  const title = usePageTitle()(product.title)
  const plain = product.description?.trim()
  const nothing = <span className="text-ui-fg-muted">–</span>
  const titleClass =
    "sfs-product-title sfs-image-line text-ui-fg-base font-medium"

  return (
    <Table.Row>
      <Table.Cell>
        <div className="sfs-product-name">
          <span className="sfs-product-picture bg-ui-bg-component text-ui-fg-muted">
            {thumbnail ? (
              // Its title is beside it.
              <img src={thumbnail} alt="" loading="lazy" decoding="async" />
            ) : (
              <Photo aria-hidden />
            )}
          </span>
          <div className="sfs-product-text">
            {entry ? (
              <Link
                to={{ pathname: editorPath(entry), search }}
                title={title}
                className={titleClass}
              >
                {title}
              </Link>
            ) : (
              // Only "Write description" begins one.
              <span title={title} className={titleClass}>
                {title}
              </span>
            )}
            <div className="sfs-narrow">
              {entry ? (
                <div className="sfs-marks">
                  <EntryStatus entry={entry} />
                  <TranslationsMark
                    status={entry.translation_status}
                    languages={languages}
                    isInColumn={false}
                  />
                </div>
              ) : (
                // No column says here what there is none of.
                <span className="text-ui-fg-muted">
                  {t("storefrontStudio.products.actions.none")}
                </span>
              )}
            </div>
          </div>
        </div>
      </Table.Cell>
      <Table.Cell className="sfs-wide">
        {plain ? (
          <span title={plain} className="sfs-image-line">
            {plain}
          </span>
        ) : (
          <span className="text-ui-fg-muted">
            {t("storefrontStudio.products.noPlain")}
          </span>
        )}
      </Table.Cell>
      <Table.Cell className="sfs-wide">
        {entry ? (
          <EntryStatus entry={entry} />
        ) : (
          <span className="text-ui-fg-muted">
            {t("storefrontStudio.products.none")}
          </span>
        )}
      </Table.Cell>
      {hasLanguages && (
        <Table.Cell className="sfs-wide">
          {entry && entry.translation_status.length > 0 ? (
            <TranslationsMark
              status={entry.translation_status}
              languages={languages}
              isInColumn
            />
          ) : (
            nothing
          )}
        </Table.Cell>
      )}
      <Table.Cell className="sfs-wide">
        {entry ? (
          <time dateTime={entry.draft.saved_at}>
            {editedAt(new Date(entry.draft.saved_at))}
          </time>
        ) : (
          nothing
        )}
      </Table.Cell>
      <Table.Cell className="sfs-actions-column">
        <ProductActions
          product={product}
          // Without a description, the menu has nothing that opens a dialog.
          onOpen={(dialog) => entry && onOpen({ product, entry, dialog })}
        />
      </Table.Cell>
    </Table.Row>
  )
}
