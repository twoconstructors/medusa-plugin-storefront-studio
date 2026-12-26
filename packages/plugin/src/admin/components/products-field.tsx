import { Badge, Button } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { moved } from "../lib/blocks"
import { useReferenceNames } from "../lib/products"
import { useNextFocus } from "../lib/use-next-focus"
import type { ControlProps } from "./form-field"
import { NamesFailure } from "./names-failure"
import { moveWithKeys, PlaceMenu } from "./place-menu"
import { ProductPicker } from "./product-picker"

/**
 * The chosen products in their order, each with a menu to move it and to take it
 * out, and the button that opens the list of all products.
 */
export const ProductsField = ({
  id,
  "aria-invalid": isInvalid,
  "aria-describedby": describedBy,
  label,
  path,
  value,
  onChange,
}: ControlProps & {
  label: string
  /** Of the field, for a link that leads to one of the products. */
  path: string
  /** Their ids. There may be no such product any more. */
  value: string[]
  onChange: (value: string[]) => void
}) => {
  const { t } = useTranslation()
  const names = useReferenceNames("products", value)
  const [isPicking, setPicking] = useState(false)
  /** For a screen reader, which does not see a product move. */
  const [announcement, setAnnouncement] = useState("")
  const setNextFocus = useNextFocus()
  const focusNext = (id: string) =>
    setNextFocus(() => document.getElementById(id))
  const badgeId = (product: string) => `${id}-${product}`

  useEffect(() => {
    // The server can know better, such as of one that was deleted meanwhile.
    if (isInvalid && value.length > 0) {
      void names.refetch()
    }
  }, [isInvalid])

  const move = (product: string, by: -1 | 1, focusId: string) => {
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
          <ol aria-label={label} className="sfs-chosen-products">
            {value.map((product, index) => {
              const name = names.textOf(product)
              return (
                <li
                  key={product}
                  data-path={`${path}.${product}`}
                  onKeyDownCapture={moveWithKeys((by, focusId) =>
                    move(product, by, focusId)
                  )}
                >
                  <PlaceMenu
                    id={badgeId(product)}
                    name={name}
                    trigger={
                      <button
                        type="button"
                        title={name}
                        className="sfs-chosen-product rounded-md outline-hidden focus-visible:shadow-borders-focus"
                      >
                        <Badge
                          size="2xsmall"
                          color={names.isGone(product) ? "red" : "grey"}
                        >
                          <span className="sfs-cut">{name}</span>
                        </Badge>
                      </button>
                    }
                    canRemove
                    isInLine
                    whyNotUp={
                      index === 0
                        ? t("storefrontStudio.editor.items.isFirst")
                        : undefined
                    }
                    whyNotDown={
                      index === value.length - 1
                        ? t("storefrontStudio.editor.items.isLast")
                        : undefined
                    }
                    side="bottom"
                    onAction={(action) =>
                      action === "remove"
                        ? remove(product)
                        : move(
                            product,
                            action === "up" ? -1 : 1,
                            badgeId(product)
                          )
                    }
                  />
                </li>
              )
            })}
          </ol>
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
