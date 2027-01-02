import { BuildingStorefront, Plus, Trash } from "@medusajs/icons"
import { Select } from "@medusajs/ui"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { useContentPermissions } from "../lib/api/content-permissions"
import type { Entry } from "../lib/api/entries"
import { takeReturnedFocus } from "../lib/return-focus"
import type { SalesChannel } from "../lib/api/sales-channels"
import { settingsChannelOf } from "../lib/sections"
import {
  usersOfDefault,
  type SettingsSet,
  type SettingsSets,
} from "../lib/api/settings-sets"
import { useWordList } from "../lib/texts/use-edited-at"
import { ActionButton } from "./action-button"
import { MenuAction } from "./menu-action"
import { focusRowMenu, RowMenu } from "./row-menu"

const DEFAULT = "default"
const MENU = "settings"
const ADD_BUTTON_ID = "sfs-add-settings"

/** After the drawer that it opens. */
export const focusAddSettings = () =>
  document.getElementById(ADD_BUTTON_ID)?.focus()
/** After the question that it opens. */
export const focusSettingsMenu = () => focusRowMenu(MENU)

/**
 * Whether there is any choice. A store with one sales channel has none, unless there are
 * settings of a channel from before, which must be found to be edited or deleted.
 */
export const hasSettingsChoice = ({ sets, channels, problem }: SettingsSets) =>
  problem !== undefined ||
  channels.length > 1 ||
  sets.some(({ channelId }) => channelId !== null)

/**
 * Which settings the form shows, with the way to the others: who uses them, and what can
 * be done with a set as a whole.
 */
export const SettingsBar = ({
  known,
  entry,
  path,
  isInert,
  onChoose,
  onAdd,
  onDelete,
}: {
  known: SettingsSets
  /** What the form shows. Missing for default settings that are not stored. */
  entry: Entry | undefined
  /** Of the page, to take the focus that another set gives back to it. */
  path: string
  isInert: boolean
  /** Without an id for the default settings. */
  onChoose: (id: string | undefined) => void
  onAdd: () => void
  onDelete: () => void
}) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.settings.sets.${key}`)
  const { reasonNotTo } = useContentPermissions()
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (takeReturnedFocus(path) && document.activeElement === document.body) {
      trigger.current?.focus()
    }
  }, [path])

  const sets = withShown(known.sets, entry)
  const channelId = entry ? settingsChannelOf(entry) : null
  const options = useOptions(known, sets)
  const { problem, channels } = known
  const hasEveryOwn = channels.every(({ id }) =>
    sets.some((set) => set.channelId === id)
  )

  return (
    <div
      className="sfs-settings-bar border-t bg-ui-bg-subtle"
      inert={isInert}
    >
      <div className="sfs-settings-choice">
        <Select
          value={channelId === null ? DEFAULT : entry?.id}
          onValueChange={(id) => onChoose(id === DEFAULT ? undefined : id)}
        >
          <Select.Trigger ref={trigger} aria-label={text("label")}>
            <span className="sfs-storefront-name">
              <BuildingStorefront
                aria-hidden
                className="shrink-0 text-ui-fg-muted"
              />
              <Select.Value />
            </span>
          </Select.Trigger>
          <Select.Content className="sfs-options">
            <Select.Item value={DEFAULT}>{text("default")}</Select.Item>
            {options.map(({ id, name }) => (
              <Select.Item key={id} value={id}>
                {name}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      </div>
      <p className="sfs-settings-usage text-ui-fg-muted">
        <Usage
          known={known}
          sets={sets}
          channelId={channelId}
          isLive={entry !== undefined && entry.status !== "draft"}
        />{" "}
        {problem && text(problem)}
      </p>
      {problem === "failed" && (
        <ActionButton
          variant="secondary"
          reason={undefined}
          isBusy={known.isFetching}
          onClick={() => {
            // The button goes when it worked.
            trigger.current?.focus()
            void known.refetch()
          }}
        >
          {t("storefrontStudio.list.tryAgain")}
        </ActionButton>
      )}
      <ActionButton
        id={ADD_BUTTON_ID}
        variant="secondary"
        reason={
          reasonNotTo("create", "update") ??
          (problem === "forbidden"
            ? text("add.forbidden")
            : problem
              ? text("add.failed")
              : hasEveryOwn
                ? text("add.none")
                : undefined)
        }
        onClick={onAdd}
      >
        <Plus aria-hidden />
        {text("add.action")}
      </ActionButton>
      <RowMenu rowId={MENU} label={text("menu")}>
        {(afterwards) => (
          <MenuAction
            icon={<Trash />}
            label={text("delete.action")}
            isDangerous
            reason={
              channelId === null
                ? text("delete.default")
                : reasonNotTo("delete")
            }
            onSelect={afterwards(onDelete)}
          />
        )}
      </RowMenu>
    </div>
  )
}

/** With the one that the form shows as it is now, which can be newer than the list. */
const withShown = (
  sets: SettingsSet[],
  entry: Entry | undefined
): SettingsSet[] =>
  entry
    ? [
        ...sets.filter(({ id }) => id !== entry.id),
        {
          id: entry.id,
          channelId: settingsChannelOf(entry),
          isLive: entry.status !== "draft",
        },
      ]
    : sets

/**
 * The sets of sales channels, by name. Those without one are at the end, with a number
 * when there are several, so that they can be told apart.
 */
function useOptions(
  { nameOf, isGone }: SettingsSets,
  sets: SettingsSet[]
): { id: string; name: string }[] {
  const { t, i18n } = useTranslation()
  const own = sets.flatMap(({ id, channelId }) =>
    channelId === null ? [] : { id, channelId, name: nameOf(channelId) }
  )
  const named = own.flatMap(({ id, name }) =>
    name === undefined ? [] : { id, name }
  )
  const unnamed = own
    .filter(({ name }) => name === undefined)
    .sort((one, other) => (one.id < other.id ? -1 : 1))
  return [
    ...named.sort((one, other) =>
      one.name.localeCompare(other.name, i18n.language.slice(0, 2))
    ),
    ...unnamed.map(({ id, channelId }, index) => {
      const name = t(
        isGone(channelId)
          ? "storefrontStudio.channels.deleted"
          : "storefrontStudio.settings.sets.unknown"
      )
      return {
        id,
        name: unnamed.length > 1 ? `${name} ${index + 1}` : name,
      }
    }),
  ]
}

/** Which visitors see the settings that the form shows. */
const Usage = ({
  known: { channels, problem, isDefaultLive, isGone, textOf },
  sets,
  channelId,
  isLive,
}: {
  known: SettingsSets
  sets: SettingsSet[]
  channelId: string | null
  isLive: boolean
}) => {
  const { t } = useTranslation()
  const listOf = useNameList()
  const text = (key: string, values: Record<string, unknown> = {}) =>
    t(`storefrontStudio.settings.sets.${key}`, values)

  if (channelId !== null) {
    if (isGone(channelId)) {
      return text("ofChannel.gone")
    }
    const name = textOf(channelId)
    if (isLive) {
      return text("ofChannel.live", { name })
    }
    return text(isDefaultLive ? "ofChannel.draft" : "ofChannel.draftOnly", {
      name,
    })
  }
  const state = isLive ? "live" : "draft"
  if (problem) {
    return text(`ofDefault.${state}Unknown`)
  }
  const { users, own, waiting } = usersOfDefault(sets, channels)
  const sentences = [
    users.length > 0
      ? text(`ofDefault.${state}`, { names: listOf(users) })
      : text("ofDefault.nobody"),
    own.length > 0 &&
      users.length > 0 &&
      text("ofDefault.own", { names: listOf(own), count: own.length }),
    waiting.length > 0 &&
      text("ofDefault.waiting", {
        names: listOf(waiting),
        count: waiting.length,
      }),
  ]
  return sentences.filter((sentence) => sentence !== false).join(" ")
}

/** How many names a sentence has, before it only counts the others. */
const NAMES = 4

const useNameList = () => {
  const { t } = useTranslation()
  const listOf = useWordList()
  return (channels: SalesChannel[]): string => {
    const names = channels.map(({ name }) => name)
    return names.length <= NAMES
      ? listOf(names)
      : listOf([
          ...names.slice(0, NAMES - 1),
          t("storefrontStudio.settings.sets.others", {
            count: names.length - NAMES + 1,
          }),
        ])
  }
}
