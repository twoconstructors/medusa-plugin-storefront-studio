import { CheckMini, XMarkMini } from "@medusajs/icons"
import { Badge, Button, Input, Popover, Text } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useCategoryNames, usePostCategories } from "../lib/post-categories"
import { useNextFocus } from "../lib/use-next-focus"
import { usePageTitle } from "../lib/use-page-title"
import type { ControlProps } from "./form-field"
import { moveWithArrows, Option } from "./list-filters"
import { NamesAgain } from "./names-failure"

/**
 * The categories of a post, each with a button to take it out, and the button that
 * opens the list of all. They stand in the order in which they were chosen.
 */
export const CategoriesField = ({
  id,
  "aria-invalid": isInvalid,
  "aria-describedby": describedBy,
  label,
  value,
  onChange,
}: ControlProps & {
  label: string
  /** Their ids. There may be no such category any more. */
  value: string[]
  onChange: (value: string[]) => void
}) => {
  const { t } = useTranslation()
  const categories = usePostCategories()
  const names = useCategoryNames(categories)
  const setNextFocus = useNextFocus()
  const buttonId = (category: string) => `${id}-${category}`

  const remove = (category: string) => {
    const index = value.indexOf(category)
    const neighbour = value[index + 1] ?? value[index - 1]
    onChange(value.filter((other) => other !== category))
    setNextFocus(() =>
      document.getElementById(neighbour === undefined ? id : buttonId(neighbour))
    )
  }
  const toggle = (category: string) =>
    onChange(
      value.includes(category)
        ? value.filter((other) => other !== category)
        : [...value, category]
    )

  return (
    <>
      <div className="sfs-chosen">
        {value.length > 0 && (
          <ul aria-label={label} className="sfs-chosen-products">
            {value.map((category) => (
              <li key={category}>
                <Badge
                  size="2xsmall"
                  color={names.isGone(category) ? "red" : "grey"}
                  className="sfs-chosen-category"
                >
                  <span className="sfs-cut" title={names.textOf(category)}>
                    {names.textOf(category)}
                  </span>
                  <button
                    id={buttonId(category)}
                    type="button"
                    className="rounded-md outline-hidden focus-visible:shadow-borders-focus"
                    aria-label={t("storefrontStudio.editor.categories.remove", {
                      name: names.textOf(category),
                    })}
                    onClick={() => remove(category)}
                  >
                    <XMarkMini />
                  </button>
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <Popover
          onOpenChange={(isOpen) => {
            // One can have been made in another window meanwhile.
            if (isOpen) {
              void categories.refetch()
            }
          }}
        >
          <Popover.Trigger asChild>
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
              aria-invalid={isInvalid}
              aria-describedby={describedBy}
            >
              {t(
                value.length > 0
                  ? "storefrontStudio.editor.products.edit"
                  : "storefrontStudio.editor.categories.choose"
              )}
            </Button>
          </Popover.Trigger>
          <Popover.Content
            aria-label={label}
            align="end"
            className="sfs-collections"
            collisionPadding={8}
          >
            <Choices categories={categories} value={value} onToggle={toggle} />
          </Popover.Content>
        </Popover>
      </div>
      {names.error && (
        <NamesAgain
          text={t("storefrontStudio.editor.categories.failed")}
          names={names}
          fieldId={id}
        />
      )}
    </>
  )
}

/** All of them, with a mark at those that are chosen. */
const Choices = ({
  categories: { data, isError },
  value,
  onToggle,
}: {
  categories: ReturnType<typeof usePostCategories>
  value: string[]
  onToggle: (category: string) => void
}) => {
  const { t } = useTranslation()
  const pageTitle = usePageTitle()
  const [text, setText] = useState("")
  const q = text.trim().toLowerCase()
  const found = (data ?? [])
    .map(({ id, title }) => ({ id, title: pageTitle(title) }))
    .filter(({ title }) => title.toLowerCase().includes(q))
  const note = (key: string) =>
    t(`storefrontStudio.editor.linkTarget.lists.post_category.${key}`)

  return (
    <div onKeyDown={moveWithArrows}>
      <Input
        type="search"
        className="sfs-input"
        autoComplete="off"
        aria-label={note("search")}
        placeholder={note("search")}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="sfs-collection-list">
        {found.map(({ id, title }) => (
          <Option
            key={id}
            isOn={value.includes(id)}
            icon={<CheckMini />}
            onClick={() => onToggle(id)}
          >
            {title}
          </Option>
        ))}
      </div>
      <Text
        size="small"
        leading="compact"
        role="status"
        className="sfs-collection-note text-ui-fg-muted"
      >
        {!data
          ? note(isError ? "failed" : "loading")
          : found.length === 0 &&
            note(data.length === 0 ? "noneInStore" : "noResults")}
      </Text>
    </div>
  )
}
