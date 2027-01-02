import { Checkbox, CommandBar, Table, toast } from "@medusajs/ui"
import { useMutation, type QueryKey } from "@tanstack/react-query"
import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { MAX_BATCH } from "../lib/api/batch"
import { isMissing } from "../lib/api/errors"
import { useErrorText } from "../lib/texts/use-error-text"
import type { Selection } from "../lib/hooks/use-selection"
import { ConfirmDialog } from "./confirm-dialog"

/** Above the checkboxes of the rows. */
export const SelectPageCell = ({ selection }: { selection: Selection }) => {
  const { t } = useTranslation()
  return (
    <Table.HeaderCell className="sfs-select-column">
      <Checkbox
        aria-label={t("storefrontStudio.selection.page")}
        checked={selection.onPage}
        onCheckedChange={selection.togglePage}
      />
    </Table.HeaderCell>
  )
}

export const SelectCell = ({
  id,
  name,
  selection,
}: {
  id: string
  name: string
  selection: Selection
}) => {
  const { t } = useTranslation()
  return (
    <Table.Cell className="sfs-select-column">
      <Checkbox
        aria-label={t("storefrontStudio.selection.row", { name })}
        checked={selection.has(id)}
        onCheckedChange={() => selection.toggle(id)}
      />
    </Table.Cell>
  )
}

/**
 * The bar of Medusa's lists, with what can be done with the selected rows: to select
 * all that the list finds, and to delete them after a question.
 */
export const SelectionBar = ({
  selection,
  count,
  isPaused,
  texts,
  findAll,
  remove,
  touches,
  reason,
  headingId,
}: {
  selection: Selection
  /** How many the list finds, on all pages. */
  count: number
  /** While something is open over the list, which the bar's keys would reach. */
  isPaused: boolean
  /** The key of the texts of the question: `title`, `text` and `done`. */
  texts: string
  /** The ids of all that the list finds. */
  findAll: () => Promise<string[]>
  remove: (ids: string[]) => Promise<void>
  /** What is loaded again after that. */
  touches: readonly QueryKey[]
  /** In place of the words of an error, where it gives any. */
  reason?: (error: unknown) => string | undefined
  /** Gets the focus when the rows are gone. */
  headingId: string
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const allId = useId()
  const deleteId = useId()
  const bar = useRef<HTMLDivElement>(null)
  /** Those that the question is about. */
  const [asked, setAsked] = useState<string[]>()
  const isDone = useRef(false)
  const isGone = useRef(false)
  const all = useMutation({
    // The list can be another one when they are there.
    mutationFn: async (foundFor: string) => ({ ids: await findAll(), foundFor }),
    onSuccess: ({ ids, foundFor }) => {
      selection.selectAll(ids, foundFor)
      // The button goes, and the focus would go with it.
      if (document.activeElement?.id === allId) {
        document.getElementById(deleteId)?.focus()
      }
    },
    onError: (error) =>
      toast.error(t("storefrontStudio.selection.allFailed"), {
        description: errorText(error),
      }),
    networkMode: "always",
  })
  const selected = selection.ids.length
  const most = Math.min(count, MAX_BATCH)
  // The bar is still there while it fades out, and its keys with it. Medusa's command
  // takes only the key away when it is disabled.
  const isOff =
    isPaused || selected === 0 || asked !== undefined || all.isPending
  /** The bar's keys are those of letters, which also lead through a menu. */
  const isMenuOpen = () =>
    [...document.querySelectorAll("[role=menu], [role=dialog]")].some(
      (element) => !element.contains(bar.current)
    )

  return (
    <>
      <CommandBar open={selected > 0 && (!isPaused || asked !== undefined)}>
        <CommandBar.Bar
          className="sfs-selection"
          // Medusa's bar is a dialog, which needs a name.
          ref={(element) => {
            bar.current = element
            element
              ?.closest("[role=dialog]")
              ?.setAttribute("aria-label", t("storefrontStudio.selection.label"))
          }}
        >
          <CommandBar.Value role="status">
            {t("storefrontStudio.selection.count", { count: selected })}
          </CommandBar.Value>
          {selected < most && (
            <>
              <CommandBar.Seperator />
              <CommandBar.Command
                id={allId}
                action={() => {
                  if (!isOff && !isMenuOpen()) {
                    all.mutate(selection.shownFor)
                  }
                }}
                label={t(
                  count > MAX_BATCH
                    ? "storefrontStudio.selection.first"
                    : "storefrontStudio.selection.all",
                  { count: most }
                )}
                shortcut="a"
                disabled={isOff}
                aria-disabled={isOff}
              />
            </>
          )}
          <CommandBar.Seperator />
          <CommandBar.Command
            id={deleteId}
            action={() => {
              if (!isOff && !isMenuOpen()) {
                isDone.current = false
                isGone.current = false
                setAsked(selection.ids)
              }
            }}
            label={t("storefrontStudio.selection.delete")}
            shortcut="d"
            disabled={isOff}
            aria-disabled={isOff}
          />
        </CommandBar.Bar>
      </CommandBar>
      {asked && (
        <ConfirmDialog
          title={t(`${texts}.title`, { count: asked.length })}
          description={<p>{t(`${texts}.text`, { count: asked.length })}</p>}
          action={t("storefrontStudio.selection.delete")}
          isDangerous
          touches={touches}
          change={() =>
            remove(asked).catch((error) => {
              isGone.current = isMissing(error)
              throw error
            })
          }
          reason={(error) =>
            isMissing(error)
              ? t("storefrontStudio.selection.gone")
              : reason?.(error)
          }
          onDone={() => {
            toast.success(t(`${texts}.done`, { count: asked.length }))
            isDone.current = true
            selection.clear()
          }}
          onClose={() => {
            setAsked(undefined)
            // On this page, what is gone is not selected any more. Of the others,
            // nobody knows which it is.
            if (isGone.current && selection.isFromAll) {
              isDone.current = true
              selection.clear()
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // The bar goes after a delete, but not at once.
            const back =
              (isDone.current ? null : document.getElementById(deleteId)) ??
              document.getElementById(headingId)
            back?.focus()
          }}
        />
      )}
    </>
  )
}
