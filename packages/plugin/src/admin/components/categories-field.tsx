import { CheckMini, Plus, XMarkMini } from "@medusajs/icons"
import { Badge, Button, Input, Popover, Text } from "@medusajs/ui"
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useContentPermissions } from "../lib/api/content-permissions"
import {
  useCategoryNames,
  useCreateCategory,
  usePostCategories,
} from "../lib/api/post-categories"
import { useErrorText } from "../lib/texts/use-error-text"
import { useNextFocus } from "../lib/hooks/use-next-focus"
import { asShown, usePageTitle } from "../lib/texts/use-page-title"
import { ActionButton } from "./action-button"
import { ErrorHint, type ControlProps } from "./form-field"
import { isFoundBy, moveWithArrows, Option } from "./list-filters"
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
  const { create, isCreating, error } = useCreateCategory()
  // A category is there only a while after it was asked for. Until then others can be
  // chosen, and the list or even the whole form can be closed.
  const latest = useRef({ value, onChange })
  useLayoutEffect(() => {
    latest.current = { value, onChange }
  })
  const createAndChoose = async (title: string): Promise<boolean> => {
    const id = await create(title)
    if (id !== undefined) {
      const { value, onChange } = latest.current
      onChange(value.includes(id) ? value : [...value, id])
    }
    return id !== undefined
  }
  const buttonId = (category: string) => `${id}-${category}`
  const text = (key: string, values = {}) =>
    t(`storefrontStudio.editor.categories.${key}`, values)

  const remove = (category: string) => {
    const index = value.indexOf(category)
    const neighbour = value[index + 1] ?? value[index - 1]
    onChange(value.filter((other) => other !== category))
    setNextFocus(() =>
      document.getElementById(
        neighbour === undefined ? id : buttonId(neighbour)
      )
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
      <Popover
        onOpenChange={(isOpen) => {
          // One can have been made in another window meanwhile.
          if (isOpen) {
            void categories.refetch()
          }
        }}
      >
        <Popover.Anchor asChild>
          <div
            className="sfs-chosen-box txt-compact-small"
            data-invalid={isInvalid}
          >
            {value.length > 0 ? (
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
                        aria-label={text("remove", {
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
            ) : (
              <span className="sfs-chosen-none text-ui-fg-muted">
                {text("none")}
              </span>
            )}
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
                    : text("chooseLabel", { label })
                }
                aria-invalid={isInvalid}
                aria-describedby={describedBy}
              >
                {value.length > 0
                  ? t("storefrontStudio.editor.products.edit")
                  : text("choose")}
              </Button>
            </Popover.Trigger>
          </div>
        </Popover.Anchor>
        <Popover.Content
          aria-label={label}
          align="start"
          className="sfs-collections"
          collisionPadding={8}
        >
          <Choices
            categories={categories}
            value={value}
            onToggle={toggle}
            creating={{ create: createAndChoose, isCreating, error }}
          />
        </Popover.Content>
      </Popover>
      {names.error && (
        <NamesAgain text={text("failed")} names={names} fieldId={id} />
      )}
    </>
  )
}

type Creating = {
  /** Whether it is there now, and chosen. */
  create: (title: string) => Promise<boolean>
  isCreating: boolean
  /** Why the last one could not be made. */
  error: unknown
}

/** All of them, with a mark at those that are chosen, and a way to one more. */
const Choices = ({
  categories: { data, isError },
  value,
  onToggle,
  creating,
}: {
  categories: ReturnType<typeof usePostCategories>
  value: string[]
  onToggle: (category: string) => void
  creating: Creating
}) => {
  const { t } = useTranslation()
  const pageTitle = usePageTitle()
  const [text, setText] = useState("")
  const [isNaming, setNaming] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const createId = useId()
  const setNextFocus = useNextFocus()
  const { reasonNotTo } = useContentPermissions()
  const notToCreate = reasonNotTo("create")
  const found = (data ?? [])
    .map((category) => ({ ...category, title: pageTitle(category.title) }))
    .filter(({ title }) => isFoundBy(text, title))
  const note = (key: string) =>
    t(`storefrontStudio.editor.linkTarget.lists.post_category.${key}`)

  return (
    <div>
      <div onKeyDown={moveWithArrows}>
        <Input
          ref={search}
          type="search"
          className="sfs-input"
          autoComplete="off"
          aria-label={note("search")}
          placeholder={note("search")}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="sfs-collection-list">
          {found.map(({ id, title, isLive, postCount }) => (
            <Option
              key={id}
              isOn={value.includes(id)}
              icon={<CheckMini />}
              note={
                isLive
                  ? t("storefrontStudio.categories.count", { count: postCount })
                  : t("storefrontStudio.editor.categories.draft")
              }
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
              (data.length === 0
                ? t("storefrontStudio.editor.categories.none")
                : note("noResults"))}
        </Text>
      </div>
      <div className="sfs-create-category border-t">
        {notToCreate !== undefined ? (
          <Text size="small" className="sfs-collection-note text-ui-fg-muted">
            {notToCreate}
          </Text>
        ) : isNaming ? (
          <NewCategory
            // What was looked for and is not there is what is to be made.
            suggestion={found.length === 0 ? text.trim() : ""}
            creating={creating}
            onCreated={() => {
              setNaming(false)
              setText("")
              setNextFocus(() => search.current)
            }}
            onCancel={() => {
              setNaming(false)
              setNextFocus(() => document.getElementById(createId))
            }}
          />
        ) : (
          <button
            id={createId}
            type="button"
            className="sfs-create-button txt-compact-small rounded-md outline-hidden transition-colors hover:bg-ui-bg-base-hover focus-visible:bg-ui-bg-base-pressed"
            onClick={() => setNaming(true)}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-ui-fg-muted">
              <Plus aria-hidden />
            </span>
            {t("storefrontStudio.editor.categories.create.action")}
          </button>
        )}
      </div>
    </div>
  )
}

/** The name of a category that does not exist yet. It begins as a draft. */
const NewCategory = ({
  suggestion,
  creating: { create, isCreating, error },
  onCreated,
  onCancel,
}: {
  suggestion: string
  creating: Creating
  onCreated: () => void
  onCancel: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [name, setName] = useState(suggestion)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  useEffect(() => input.current?.select(), [])
  const text = (key: string) =>
    t(`storefrontStudio.editor.categories.create.${key}`)

  const save = async () => {
    if (asShown(name) !== "" && !isCreating && (await create(name.trim()))) {
      onCreated()
    }
  }
  return (
    <div className="flex flex-col gap-y-2 p-2">
      <Input
        ref={input}
        className="sfs-input"
        autoComplete="off"
        aria-label={text("name")}
        aria-describedby={id}
        placeholder={text("name")}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // Not the form of the editor.
            event.preventDefault()
            void save()
          }
        }}
      />
      {error ? (
        <div role="alert">
          <ErrorHint id={id}>
            {text("failed")} {errorText(error)}
          </ErrorHint>
        </div>
      ) : (
        <span id={id} className="sfs-hint text-ui-fg-muted">
          {text("draft")}
        </span>
      )}
      <div className="flex justify-end gap-x-2">
        <Button
          type="button"
          size="small"
          variant="secondary"
          onClick={onCancel}
        >
          {text("cancel")}
        </Button>
        <ActionButton
          isBusy={isCreating}
          reason={asShown(name) === "" ? text("name") : undefined}
          onClick={() => void save()}
        >
          {text("save")}
        </ActionButton>
      </div>
    </div>
  )
}
