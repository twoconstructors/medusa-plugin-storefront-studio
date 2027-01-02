import { Badge, Button } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import type { ContentError } from "../../definitions"
import { moved } from "../lib/draft/blocks"
import { useReferenceNames } from "../lib/api/products"
import { useNextFocus } from "../lib/hooks/use-next-focus"
import type { ControlProps } from "./form-field"
import { NamesFailure } from "./names-failure"
import { moveWithKeys, PlaceMenu } from "./place-menu"
import { ProductPicker } from "./product-picker"
import { Sortable, useSortableRow } from "./sortable"

/**
 * The chosen products in their order, which can be dragged and have a menu each to
 * move them and to take them out, and the button that opens the list of all.
 */
export const ProductsField = ({
  id,
  "aria-describedby": describedBy,
  label,
  path,
  error,
  value,
  onChange,
}: ControlProps & {
  label: string
  /** Of the field, for a link that leads to one of the products. */
  path: string
  /** Why its value was refused. */
  error: ContentError | undefined
  /** Their ids. There may be no such product any more. */
  value: string[]
  onChange: (value: string[]) => void
}) => {
  const { t } = useTranslation()
  const names = useReferenceNames("products", value, error)
  const [isPicking, setPicking] = useState(false)
  /** For a screen reader, which does not see a product move. */
  const [announcement, setAnnouncement] = useState("")
  const setNextFocus = useNextFocus()
  const focusNext = (id: string) =>
    setNextFocus(() => document.getElementById(id))
  const badgeId = (product: string) => `${id}-${product}`

  const move = (product: string, by: number, focusId: string) => {
    const things = value.map((key) => ({ key }))
    const result = moved(things, product, by)
    if (result === things) {
      return
    }
    const products = result.map(({ key }) => key)
    onChange(products)
    setAnnouncement(
      t("storefrontStudio.editor.items.moved", {
        name: names.textOf(product),
        position: products.indexOf(product) + 1,
        count: products.length,
      })
    )
    focusNext(focusId)
  }
  const remove = (product: string) => {
    const index = value.indexOf(product)
    const neighbour = value[index + 1] ?? value[index - 1]
    onChange(value.filter((other) => other !== product))
    focusNext(neighbour === undefined ? id : badgeId(neighbour))
  }

  return (
    <>
      <div className="sfs-chosen">
        {value.length > 0 && (
          <Sortable
            keys={value}
            isColumn={false}
            nameOf={names.textOf}
            onAnnounce={setAnnouncement}
            onMove={move}
          >
            <ol aria-label={label} className="sfs-chosen-products">
              {value.map((product, index) => (
                <ChosenProduct
                  key={product}
                  id={badgeId(product)}
                  product={product}
                  path={`${path}.${product}`}
                  name={names.textOf(product)}
                  isGone={names.isGone(product)}
                  isFirst={index === 0}
                  isLast={index === value.length - 1}
                  onMove={(by, focusId) => move(product, by, focusId)}
                  onRemove={() => remove(product)}
                />
              ))}
            </ol>
          </Sortable>
        )}
        <Button
          id={id}
          type="button"
          size="small"
          variant="secondary"
          className="sfs-choose shrink-0"
          data-control
          aria-label={
            value.length > 0
              ? t("storefrontStudio.editor.products.editLabel", { label })
              : undefined
          }
          aria-describedby={describedBy}
          onClick={() => setPicking(true)}
        >
          {t(
            value.length > 0
              ? "storefrontStudio.editor.products.edit"
              : "storefrontStudio.editor.products.choose"
          )}
        </Button>
      </div>
      {names.error && (
        <NamesFailure kind="products" names={names} fieldId={id} />
      )}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {isPicking && (
        <ProductPicker
          fieldPath={path}
          current={value}
          onSave={(products) => {
            setPicking(false)
            onChange(products)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  )
}

/** Dragged by itself. A click or Enter opens its menu, and Space picks it up. */
const ChosenProduct = ({
  id,
  product,
  path,
  name,
  isGone,
  isFirst,
  isLast,
  onMove,
  onRemove,
}: {
  id: string
  product: string
  path: string
  name: string
  isGone: boolean
  isFirst: boolean
  isLast: boolean
  onMove: (by: number, focusId: string) => void
  onRemove: () => void
}) => {
  const { t } = useTranslation()
  const { row, button, isSorting } = useSortableRow(product)
  return (
    <li
      {...row}
      data-path={path}
      onKeyDownCapture={isSorting ? undefined : moveWithKeys(onMove)}
    >
      <PlaceMenu
        id={id}
        name={name}
        trigger={
          <button
            type="button"
            title={name}
            className="sfs-chosen-product rounded-md outline-hidden focus-visible:shadow-borders-focus"
            {...button}
            onPointerDown={(event) => {
              button.onPointerDown?.(event)
              // The menu would open before it is known whether this is a drag.
              event.preventDefault()
            }}
            onKeyDown={(event) => {
              button.onKeyDown?.(event)
              // The key that put it down can still be held, and would open the menu.
              const isHeld =
                event.repeat && (event.key === " " || event.key === "Enter")
              if (isSorting || isHeld) {
                event.preventDefault()
              }
            }}
            // Where Space clicks a button when it is let go.
            onKeyUp={(event) => {
              if (event.key === " ") {
                event.preventDefault()
              }
            }}
          >
            <Badge size="2xsmall" color={isGone ? "red" : "grey"}>
              <span className="sfs-cut">{name}</span>
            </Badge>
          </button>
        }
        canRemove
        isInLine
        whyNotUp={
          isFirst ? t("storefrontStudio.editor.items.isFirst") : undefined
        }
        whyNotDown={
          isLast ? t("storefrontStudio.editor.items.isLast") : undefined
        }
        side="bottom"
        onAction={(action) =>
          action === "remove" ? onRemove() : onMove(action === "up" ? -1 : 1, id)
        }
      />
    </li>
  )
}
