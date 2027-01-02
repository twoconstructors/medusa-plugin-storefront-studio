import { History as HistoryIcon, Trash } from "@medusajs/icons"
import { Container, Heading, IconButton, Skeleton } from "@medusajs/ui"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  useLocation,
  useNavigate,
  type NavigateOptions,
} from "react-router-dom"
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
import {
  itemFieldPath,
  localeOf,
  ownFieldPath,
  wholeAt,
} from "../lib/draft-parts"
import type { DraftStore, Undone } from "../lib/draft-store"
import { EditedTypeContext } from "../lib/edited-type"
import {
  createDefaultSettings,
  sendSettings,
  useOpenedSettings,
  type OpenedEntry,
} from "../lib/entries"
import { shownPath, type Place } from "../lib/places"
import { returnFocusTo } from "../lib/return-focus"
import { markOf } from "../lib/schedule"
import { SETTINGS_PATH, settingsChannelOf } from "../lib/sections"
import { SETTINGS_GROUPS } from "../lib/settings-groups"
import { useSettingsSets, type SettingsSets } from "../lib/settings-sets"
import { useItemName } from "../lib/use-block-name"
import { useContentErrorText } from "../lib/use-content-error-text"
import { useEditorLanguages } from "../lib/use-editor-languages"
import { LanguagesContext } from "../lib/use-readable"
import { AddSettingsDrawer } from "./add-settings-drawer"
import { DefinitionFields, FieldControl } from "./definition-fields"
import { DeleteSettingsDialog } from "./delete-settings-dialog"
import {
  EditorDialogs,
  EditorNotices,
  LastStep,
  useDraftEditor,
} from "./draft-editor"
import { DraftFields } from "./draft-fields"
import {
  LanguageChoice,
  LanguageNotices,
  useEditedLanguage,
} from "./edited-language"
import { PublishButton, SaveProgress } from "./editor-header"
import {
  CONTROL,
  ErrorHint,
  focusField,
  focusOn,
  focusUndone,
  FormField,
} from "./form-field"
import { AddItemButton, useListItems } from "./list-items"
import { LiveMessage } from "./live-message"
import { LoadFailure } from "./load-failure"
import { BarButton } from "./preview"
import { PublishSummary } from "./publish-summary"
import { ScheduleCard } from "./schedule-card"
import { RestoredMessage, RestoreQuestion, useRestore } from "./restore"
import { hasSettingsChoice, SettingsBar } from "./settings-bar"
import { HISTORY_BUTTON_ID, SettingsHistory } from "./settings-history"
import { StatusMark } from "./status-mark"
import { TranslationFields, type Translating } from "./translation-fields"

/**
 * What every page of a storefront shares: the settings of one sales channel by their id,
 * or without one those of all channels that have none of their own. It is a page of its
 * own, with the drafts and the publish of the page editor. Opening it stores nothing.
 * Another `id` needs another `key`.
 */
export const SettingsForm = ({ id }: { id?: string }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const opened = useOpenedSettings(id)
  const known = useSettingsSets()
  const [isShown, setShown] = useState(false)
  // Or the form would jump down when it is known that there is a choice. Once it is
  // there it stays, whatever loads again: without it, what is not saved would be gone.
  if (opened.data && (isShown || known.isReady)) {
    if (!isShown) {
      setShown(true)
    }
    return (
      <EditedTypeContext value="settings">
        <Form opened={opened.data} known={known} />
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
            // The default ones are there, whatever is stored.
            onClose={
              id === undefined
                ? undefined
                : () => navigate(SETTINGS_PATH, { replace: true })
            }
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

const Form = ({
  opened,
  known: knownSets,
}: {
  opened: OpenedEntry
  known: SettingsSets
}) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const id = useId()
  const { definition, blockTypes } = opened
  const known = useEditorLanguages()
  const { languages, nameOf: languageName, context: languagesContext } = known
  const { locales: codes } = languagesContext
  const [isHistoryOpen, setHistoryOpen] = useState(false)
  /** What is about to be done with a set as a whole. */
  const [asked, setAsked] = useState<"add" | "delete">()

  /** One in a language that cannot be chosen is above the form of the original. */
  const showLanguage = (locale: string | undefined) =>
    setLocale(
      locale !== undefined && codes.includes(locale) ? locale : undefined
    )
  const goTo = (place: Place) => {
    showLanguage(place.locale)
    setTarget({ focus: () => focusField(shownPath(place)) })
  }
  const goToUndone = ({ path, before, after }: Undone) => {
    const item = wholeAt(path)?.item
    if (!item) {
      showLanguage(localeOf(path))
      // The switch of a language is only in the summary.
      setTarget({ focus: () => focusUndone(path) })
      return
    }
    // Links are added and removed in the original. One that is gone leaves the focus
    // to the one in its place.
    setLocale(undefined)
    const { list, key } = item
    const next = keyNear(key, itemsOf(before, list), itemsOf(after, list))
    setTarget({
      focus: () =>
        focusOn(
          next === undefined
            ? document.getElementById(ADD_LINK_ID)
            : linkInput(next)
        ),
    })
  }
  const editor = useDraftEditor({
    opened,
    create: createDefaultSettings,
    send: sendSettings,
    codes,
    isSwitchedInSummary: codes.length > 0,
    onRefused: () => setHistoryOpen(false),
    onUndone: goToUndone,
  })
  const { store, state, errors, isInert, setTarget } = editor
  const { entry, content, progress } = state
  const isReadOnly = editor.forbidden !== undefined
  const edited = useEditedLanguage(editor, known)
  const { language, setLocale, translating } = edited
  const restore = useRestore(editor, {
    onBegin: () => setHistoryOpen(false),
    onRestored: () =>
      setTarget({
        focus: () => document.getElementById(HISTORY_BUTTON_ID)?.focus(),
      }),
  })

  const channelId = entry ? settingsChannelOf(entry) : null
  /** Of a publish: about the channel, when it has these alone. */
  const publishText = (key: string) =>
    channelId === null
      ? t(`storefrontStudio.settings.${key}`)
      : t(`storefrontStudio.settings.${key}`, {
          context: "channel",
          name: knownSets.textOf(channelId),
        })
  const doneText = publishText("live")
  /** Opens other settings, without an id the default ones. What is unsaved is saved first. */
  const openSet = (id: string | undefined, options?: NavigateOptions) => {
    const path = id === undefined ? SETTINGS_PATH : `${SETTINGS_PATH}/${id}`
    // To the choice, which is loaded anew there.
    returnFocusTo(path)
    void navigate(path, options)
  }

  /** What the form has now: in a language, only what is translated. */
  const isShown = ({ name, kind, translatable }: FieldDescription) =>
    !translating ||
    (kind === "list" ? itemsOf(content, name).length > 0 : translatable)
  const listOf = (field: FieldDescription) => (
    <SocialLinks
      type={definition}
      field={field}
      values={content.fields}
      errors={errors}
      translating={translating}
      store={store}
    />
  )

  // The heading beside it says already that it is the announcement.
  const labels = { announcement: t("storefrontStudio.settings.announcement") }
  const hints = { seo_image: t("storefrontStudio.settings.sharingImage") }

  return (
    <LanguagesContext value={languagesContext}>
      <Container
        className="sfs-settings sfs-draft p-0 outline-hidden"
        // For the focus after a dialog, when what had it is gone.
        tabIndex={-1}
        onFocusCapture={edited.onFocusCapture}
      >
        <div className="sfs-settings-header">
          <div className="sfs-settings-title">
            <Heading>{t("storefrontStudio.settings.title")}</Heading>
            <StatusMark mark={entry ? markOf(entry) : "draft"} />
          </div>
          <SaveProgress state={state} className="sfs-settings-progress" />
          <LanguageChoice editor={editor} known={known} edited={edited} />
          <PublishButton
            state={state}
            reason={editor.reason}
            isPreparing={editor.isPreparing}
            doneText={doneText}
            onPublish={editor.openSummary}
          />
          <BarButton
            id={HISTORY_BUTTON_ID}
            label={t("storefrontStudio.editor.tabs.history")}
            className="sfs-history-button text-ui-fg-muted"
            onClick={() => setHistoryOpen(true)}
          >
            <HistoryIcon />
          </BarButton>
        </div>
        <div className="sfs-settings-notices">
          <EditorNotices
            editor={editor}
            languageName={languageName}
            onGoTo={goTo}
            onRestoreAgain={restore.restoreAgain}
          />
          <ScheduleCard editor={editor} />
          <DraftFields isReadOnly={isReadOnly}>
            <LanguageNotices
              editor={editor}
              known={known}
              edited={edited}
              onGoTo={goTo}
            />
          </DraftFields>
        </div>
        {hasSettingsChoice(knownSets) && (
          <SettingsBar
            known={knownSets}
            entry={entry}
            path={pathname}
            isInert={isInert}
            onChoose={openSet}
            onAdd={() => setAsked("add")}
            onDelete={() => setAsked("delete")}
          />
        )}
        {/* Each language has its own, and what is done there stays there. */}
        <div key={language?.code} inert={isInert}>
          <DraftFields isReadOnly={isReadOnly}>
            {SETTINGS_GROUPS.map(({ name, fields }) => {
              const own = definition.fields.filter(
                (field) =>
                  fields.some((name) => name === field.name) && isShown(field)
              )
              if (own.length === 0) {
                return null
              }
              const shown = {
                group: "content_types",
                definition: { ...definition, fields: own },
                pathOf: ownFieldPath,
                labels,
                hints,
                rows: ROWS,
                listOf,
              } as const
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
                    {translating ? (
                      <TranslationFields {...shown} translating={translating} />
                    ) : (
                      <DefinitionFields
                        {...shown}
                        values={content.fields}
                        errors={errors}
                        onChange={(name, value, isTyped) =>
                          store.change({ [ownFieldPath(name)]: value }, isTyped)
                        }
                      />
                    )}
                  </div>
                </section>
              )
            })}
          </DraftFields>
        </div>
        <div aria-live="polite" className="sr-only">
          <LastStep editor={editor} languageName={languageName} />
          <RestoredMessage editor={editor} restore={restore} />
        </div>
        {progress === "live" && <LiveMessage title={doneText} />}
        <EditorDialogs
          editor={editor}
          languageName={languageName}
          onLoad={({ entry }) => {
            store.replace(entry)
            // It is there to be looked at.
            setHistoryOpen(false)
          }}
        >
          {entry && editor.isReviewing && (
            <PublishSummary
              title={publishText("publish")}
              entry={entry}
              content={content}
              definition={definition}
              blockTypes={blockTypes}
              languages={languages}
              status={edited.statuses}
              languageName={languageName}
              visibility={publishText("goesLive")}
              times={editor.times}
              canEnd={editor.canEnd}
              onPublish={editor.publish}
              onClose={() => editor.setReviewing(false)}
            />
          )}
          {isHistoryOpen && (
            <SettingsHistory
              editor={editor}
              restore={restore}
              languageName={languageName}
              onClose={() => setHistoryOpen(false)}
            />
          )}
          <RestoreQuestion restore={restore} />
          {asked === "add" && (
            <AddSettingsDrawer
              known={knownSets}
              hasDefault={
                channelId === null
                  ? entry !== undefined
                  : knownSets.sets.some(({ channelId }) => channelId === null)
              }
              onSave={() => store.finish()}
              onOpen={openSet}
              onClose={() => setAsked(undefined)}
            />
          )}
          {asked === "delete" && entry && channelId !== null && (
            <DeleteSettingsDialog
              known={knownSets}
              entry={entry}
              channelId={channelId}
              store={store}
              onDeleted={() => {
                editor.guard.drop()
                openSet(undefined, { replace: true })
              }}
              onClose={() => setAsked(undefined)}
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

/**
 * Each in one row: which network it is, its address, and a bin. The links and their
 * networks are the same in every language, so a language has only the addresses.
 */
const SocialLinks = ({
  type,
  field,
  values,
  errors,
  translating,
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
  /** Missing for the original. */
  translating: Translating | undefined
  store: Pick<DraftStore<never>, "change" | "changeItems" | "willItemsBeForGood">
}) => {
  const { t } = useTranslation()
  const nameOf = useItemName("content_types")
  const errorText = useContentErrorText([])
  const definition = itemDefinition(type, field)
  const addressLabels = useAddressLabels(definition)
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
  // Such as "Instagram", or its place when its network is unknown.
  const networkOf = (item: EditedItem) => {
    const { text, numbered } = nameOf(definition, item, owner)
    return text || numbered
  }

  if (translating) {
    return (
      <ul className="sfs-settings-fields">
        {items.map((item) => (
          <li key={item.key} className="sfs-settings-fields">
            <TranslationFields
              group="content_types"
              definition={definition}
              pathOf={(name) => itemFieldPath(path, item.key, name)}
              labels={addressLabels(networkOf(item))}
              translating={translating}
            />
          </li>
        ))}
      </ul>
    )
  }
  return (
    <div className="sfs-settings-fields" data-path={path}>
      {items.length > 0 && (
        <ul className="sfs-social-links">
          {items.map((item) => {
            const pathOf = (name: string) => itemFieldPath(path, item.key, name)
            return (
              <SocialLink
                key={item.key}
                definition={definition}
                item={item}
                network={networkOf(item)}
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

/** By the field's name: what the address of a link is called, beside others. */
const useAddressLabels = ({ fields }: DefinitionDescription) => {
  const { t } = useTranslation()
  return (network: string): Record<string, string> =>
    Object.fromEntries(
      fields
        .filter(({ kind }) => kind === "link")
        .map(({ name }) => [
          name,
          t("storefrontStudio.settings.social.address", { network }),
        ])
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
  const labels = useAddressLabels(definition)(network)
  return (
    <li id={linkRowId(key)} className="sfs-social-link">
      {definition.fields.map((field) => {
        const { name, kind, options } = field
        const ownLabel = fieldLabelOf(definition.type, field)
        const label = labels[name] ?? ownLabel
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
