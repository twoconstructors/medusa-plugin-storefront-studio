import { Trash } from "@medusajs/icons"
import { Container, Heading, IconButton, Skeleton } from "@medusajs/ui"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import type {
  ContentError,
  DefinitionDescription,
  FieldDescription,
  FieldValue,
} from "../../definitions"
import {
  itemsOf,
  keyNear,
  type EditedItem,
  type EditedValues,
} from "../lib/blocks"
import {
  emptyValue,
  itemDefinition,
  useDefinitionTexts,
} from "../lib/definitions"
import { itemFieldPath, ownFieldPath, wholeAt } from "../lib/draft-parts"
import type { DraftStore, Undone } from "../lib/draft-store"
import { EditedTypeContext } from "../lib/edited-type"
import {
  createDefaultSettings,
  sendSettings,
  useOpenedSettings,
  type OpenedEntry,
} from "../lib/entries"
import { SETTINGS_GROUPS } from "../lib/settings-groups"
import { useItemName } from "../lib/use-block-name"
import { useContentErrorText } from "../lib/use-content-error-text"
import { useEditorLanguages } from "../lib/use-editor-languages"
import { LanguagesContext } from "../lib/use-readable"
import { DefinitionFields, FieldControl } from "./definition-fields"
import {
  EditorDialogs,
  EditorNotices,
  LastStep,
  useDraftEditor,
} from "./draft-editor"
import { PublishButton, SaveProgress } from "./editor-header"
import { OtherEdits, UnknownEdits } from "./edits-notice"
import { CONTROL, ErrorHint, focusField, FormField } from "./form-field"
import { AddItemButton, useListItems } from "./list-items"
import { LiveMessage } from "./live-message"
import { LoadFailure } from "./load-failure"
import { PublishSummary } from "./publish-summary"
import { StatusMark } from "./status-mark"

/**
 * What every page of a storefront shares, for all sales channels that have no settings
 * of their own. It is a page of its own, with the drafts and the publish of the page
 * editor. Opening it stores nothing.
 */
export const SettingsForm = () => {
  const { t } = useTranslation()
  const opened = useOpenedSettings()
  if (opened.data) {
    return (
      <EditedTypeContext value="settings">
        <Form opened={opened.data} />
      </EditedTypeContext>
    )
  }
  return (
    <Container className="p-0">
      <div className="sfs-settings-header">
        <Heading>{t("storefrontStudio.settings.title")}</Heading>
      </div>
      {opened.isError ? (
        <div className="sfs-settings-failure border-t">
          <LoadFailure
            texts="storefrontStudio.settings"
            error={opened.error}
            isFetching={opened.isFetching}
            onRetry={() => void opened.refetch()}
          />
        </div>
      ) : (
        <div role="status">
          <span className="sr-only">
            {t("storefrontStudio.settings.loading")}
          </span>
          {SETTINGS_GROUPS.map(({ name }) => (
            <div key={name} className="sfs-settings-group border-t">
              <Skeleton style={{ height: 24, width: 160 }} />
              <Skeleton style={{ height: 56 }} />
            </div>
          ))}
        </div>
      )}
    </Container>
  )
}

/** The languages are chosen elsewhere, so the form has none that it can show. */
const NO_LANGUAGES: string[] = []

const Form = ({ opened }: { opened: OpenedEntry }) => {
  const { t } = useTranslation()
  const id = useId()
  const { definition, blockTypes } = opened
  const {
    query: languagesQuery,
    languages,
    nameOf: languageName,
    context: languagesContext,
  } = useEditorLanguages()
  const goToUndone = ({ path, before, after }: Undone) => {
    const item = wholeAt(path)?.item
    if (!item) {
      setTarget({ focus: () => focusField(path) })
      return
    }
    // A link that is gone leaves the focus to the one in its place.
    const { list, key } = item
    const next = keyNear(key, itemsOf(before, list), itemsOf(after, list))
    setTarget({
      focus: () => {
        const element =
          next === undefined
            ? document.getElementById(ADD_LINK_ID)
            : linkInput(next)
        element?.focus()
        element?.scrollIntoView({ block: "nearest" })
      },
    })
  }
  const editor = useDraftEditor({
    opened,
    create: createDefaultSettings,
    send: sendSettings,
    codes: NO_LANGUAGES,
    onUndone: goToUndone,
  })
  const { store, state, errors, isInert, setTarget } = editor
  const { entry, content, progress } = state
  const doneText = t("storefrontStudio.settings.live")

  // The heading beside it says already that it is the announcement.
  const labels = { announcement: t("storefrontStudio.settings.announcement") }
  const hints = { seo_image: t("storefrontStudio.settings.sharingImage") }

  return (
    <LanguagesContext value={languagesContext}>
      <Container
        className="sfs-settings sfs-draft p-0 outline-hidden"
        // For the focus after a dialog, when what had it is gone.
        tabIndex={-1}
      >
        <div className="sfs-settings-header">
          <div className="sfs-settings-title">
            <Heading>{t("storefrontStudio.settings.title")}</Heading>
            <StatusMark status={entry?.status ?? "draft"} />
          </div>
          <SaveProgress state={state} className="sfs-settings-progress" />
          <PublishButton
            state={state}
            reason={editor.reason}
            isPreparing={editor.isPreparing}
            doneText={doneText}
            onPublish={() => void editor.review()}
          />
        </div>
        <div className="sfs-settings-notices">
          <EditorNotices
            editor={editor}
            languageName={languageName}
            onGoTo={({ path }) =>
              setTarget({ focus: () => focusField(path) })
            }
          />
          {entry?.medusa_edits === null && (
            <UnknownEdits inert={isInert} onRetry={() => store.readEdits()} />
          )}
          {!languagesQuery.isPending && (
            <OtherEdits
              edits={editor.unsettled}
              content={content}
              blockTypes={blockTypes}
              languageName={languageName}
              originalName={languages?.original?.name}
              inert={isInert}
              onSettle={editor.settle}
            />
          )}
        </div>
        <div inert={isInert}>
          {SETTINGS_GROUPS.map(({ name, fields }) => {
            const own = definition.fields.filter((field) =>
              fields.some((name) => name === field.name)
            )
            const title = t(`storefrontStudio.settings.groups.${name}.title`)
            const text = t(`storefrontStudio.settings.groups.${name}.text`, {
              defaultValue: "",
            })
            return (
              <section
                key={name}
                aria-labelledby={`${id}-${name}`}
                className="sfs-settings-group border-t"
              >
                <div>
                  <h2 id={`${id}-${name}`} className="sfs-settings-group-title">
                    {title}
                  </h2>
                  {text && <p className="text-ui-fg-muted">{text}</p>}
                </div>
                <div className="sfs-settings-fields">
                  <DefinitionFields
                    group="content_types"
                    definition={{ ...definition, fields: own }}
                    values={content.fields}
                    pathOf={ownFieldPath}
                    errors={errors}
                    labels={labels}
                    hints={hints}
                    rows={ROWS}
                    listOf={(field) => (
                      <SocialLinks
                        type={definition}
                        field={field}
                        values={content.fields}
                        errors={errors}
                        store={store}
                      />
                    )}
                    onChange={(name, value, isTyped) =>
                      store.change({ [ownFieldPath(name)]: value }, isTyped)
                    }
                  />
                </div>
              </section>
            )
          })}
        </div>
        <div aria-live="polite" className="sr-only">
          <LastStep editor={editor} languageName={languageName} />
        </div>
        {progress === "live" && <LiveMessage title={doneText} />}
        <EditorDialogs
          editor={editor}
          languageName={languageName}
          onLoad={({ entry }) => store.replace(entry)}
        >
          {entry && editor.isReviewing && (
            <PublishSummary
              title={t("storefrontStudio.settings.publish")}
              entry={entry}
              content={content}
              definition={definition}
              blockTypes={blockTypes}
              languageName={languageName}
              visibility={t("storefrontStudio.settings.goesLive")}
              onPublish={() => {
                editor.setReviewing(false)
                void store.publish()
              }}
              onClose={() => editor.setReviewing(false)}
            />
          )}
        </EditorDialogs>
      </Container>
    </LanguagesContext>
  )
}

/** How high a longer text is when it is empty. */
const ROWS = 2

const ADD_LINK_ID = "sfs-add-link"
const linkRowId = (key: string) => `sfs-link-${key}`

const linkRow = (key: string) => document.getElementById(linkRowId(key))
/** Where the address of a link is typed. */
const linkInput = (key: string) =>
  linkRow(key)?.querySelector<HTMLElement>("input") ?? null

/** Each in one row: which network it is, its address, and a bin. */
const SocialLinks = ({
  type,
  field,
  values,
  errors,
  store,
}: {
  /** That of the settings. */
  type: DefinitionDescription
  /** The list. */
  field: FieldDescription
  /** All of the settings. */
  values: EditedValues
  /** By path. */
  errors: Record<string, ContentError>
  store: Pick<DraftStore<never>, "change" | "changeItems" | "willItemsBeForGood">
}) => {
  const { t } = useTranslation()
  const nameOf = useItemName("content_types")
  const errorText = useContentErrorText([])
  const definition = itemDefinition(type, field)
  const owner = { fields: values }
  const items = itemsOf(owner, field.name)
  const path = ownFieldPath(field.name)
  const { add, remove, question } = useListItems({
    group: "content_types",
    definition,
    items,
    path,
    nameOf: (item) => nameOf(definition, item, owner).name,
    store,
    addId: ADD_LINK_ID,
    findNew: (key) => linkRow(key)?.querySelector<HTMLElement>(CONTROL) ?? null,
    findRow: linkInput,
  })
  const error = errors[path]

  return (
    <div className="sfs-settings-fields" data-path={path}>
      {items.length > 0 && (
        <ul className="sfs-social-links">
          {items.map((item) => {
            const { text, numbered } = nameOf(definition, item, owner)
            const pathOf = (name: string) => itemFieldPath(path, item.key, name)
            return (
              <SocialLink
                key={item.key}
                definition={definition}
                item={item}
                // Such as "Instagram", or its place when its network is unknown.
                network={text || numbered}
                pathOf={pathOf}
                errors={errors}
                onChange={(name, value, isTyped) =>
                  store.change({ [pathOf(name)]: value }, isTyped)
                }
                onRemove={() => remove(item)}
              />
            )
          })}
        </ul>
      )}
      {error && (
        <ErrorHint id={`${ADD_LINK_ID}-error`}>
          {errorText(error, { label: definition.label, kind: field.kind })}
        </ErrorHint>
      )}
      <AddItemButton id={ADD_LINK_ID} count={items.length} onClick={add}>
        {t("storefrontStudio.settings.social.add")}
      </AddItemButton>
      {question}
    </div>
  )
}

const SocialLink = ({
  definition,
  item: { key, fields },
  network,
  pathOf,
  errors,
  onChange,
  onRemove,
}: {
  /** That of an item. */
  definition: DefinitionDescription
  item: EditedItem
  /** What to call it in the names of its controls. */
  network: string
  pathOf: (name: string) => string
  errors: Record<string, ContentError>
  onChange: (name: string, value: FieldValue, isTyped: boolean) => void
  onRemove: () => void
}) => {
  const { t } = useTranslation()
  const { fieldLabelOf, optionLabelOf } = useDefinitionTexts("content_types")
  return (
    <li id={linkRowId(key)} className="sfs-social-link">
      {definition.fields.map((field) => {
        const { name, kind, options } = field
        const ownLabel = fieldLabelOf(definition.type, field)
        const label =
          kind === "link"
            ? t("storefrontStudio.settings.social.address", { network })
            : ownLabel
        return (
          <FormField
            key={name}
            label={label}
            name={ownLabel}
            isLabelHidden
            kind={kind}
            path={pathOf(name)}
            error={errors[pathOf(name)]}
          >
            {(control) => (
              <FieldControl
                {...control}
                kind={kind}
                label={label}
                rows={ROWS}
                options={options?.map((option) => ({
                  value: option.value,
                  label: optionLabelOf(definition.type, field, option),
                }))}
                value={(fields[name] as FieldValue) ?? emptyValue(field)}
                onChange={(value, isTyped) => onChange(name, value, isTyped)}
              />
            )}
          </FormField>
        )
      })}
      <IconButton
        type="button"
        size="small"
        variant="transparent"
        className="shrink-0 text-ui-fg-muted"
        aria-label={t("storefrontStudio.settings.social.remove", { network })}
        onClick={onRemove}
      >
        <Trash />
      </IconButton>
    </li>
  )
}
