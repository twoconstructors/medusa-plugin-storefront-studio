import { Button, Input, Label, Prompt } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useId, useState, type ComponentProps, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useRefresh } from "../lib/api/entries"
import { useErrorText } from "../lib/texts/use-error-text"
import { useScheduleErrorText } from "../lib/texts/use-schedule-error-text"
import { asShown } from "../lib/texts/use-page-title"
import { Failure } from "./failure"

/** What every dialog of a list gets from it. */
export type DialogProps = {
  onClose: () => void
  /** Gives the keyboard its place in the list back. */
  onCloseAutoFocus: (event: Event) => void
}

/**
 * Asks before a change. It stays open until the change is made and the screen
 * shows it, or else says why it was not made. Medusa's `usePrompt` closes first.
 */
export const ConfirmDialog = ({
  title,
  description,
  action,
  isDangerous = false,
  isReady = true,
  isStored = true,
  change,
  reason,
  onDone,
  onClose,
  onCloseAutoFocus,
  children,
}: DialogProps & {
  title: string
  description: ReactNode
  /** The label of the button that makes the change. */
  action: string
  isDangerous?: boolean
  isReady?: boolean
  /** Not for one that an editor stores later, so that there is nothing new to load. */
  isStored?: boolean
  change: () => Promise<unknown>
  /** In place of the words of an error, where it gives any. */
  reason?: (error: unknown) => string | undefined
  onDone: () => void
  children?: ReactNode
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const refresh = useRefresh()
  const { mutate, isPending, error } = useMutation({
    mutationFn: change,
    // Also after an error, which can mean that the list is out of date.
    onSettled: () => (isStored ? refresh() : undefined),
    networkMode: "always",
  })
  const scheduleError = useScheduleErrorText(error)

  return (
    <Prompt open onOpenChange={() => !isPending && onClose()}>
      <Prompt.Content
        className="sfs-confirm"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (isReady && !isPending) {
              mutate(undefined, {
                onSuccess: () => {
                  onDone()
                  onClose()
                },
              })
            }
          }}
        >
          <Prompt.Header className="sfs-confirm-header">
            <Prompt.Title>{title}</Prompt.Title>
            <Prompt.Description asChild>
              <div className="flex flex-col gap-y-4">{description}</div>
            </Prompt.Description>
          </Prompt.Header>
          {(children || error) && (
            <div className="flex flex-col gap-y-4 px-6 pt-4">
              {children}
              {error && <Failure>
                  {reason?.(error) ?? scheduleError ?? errorText(error)}
                </Failure>}
            </div>
          )}
          <Prompt.Footer>
            <Prompt.Cancel type="button" disabled={isPending}>
              {t("storefrontStudio.dialog.cancel")}
            </Prompt.Cancel>
            <Button
              type="submit"
              size="small"
              variant={isDangerous ? "danger" : "primary"}
              disabled={!isReady}
              isLoading={isPending}
            >
              {action}
            </Button>
          </Prompt.Footer>
        </form>
      </Prompt.Content>
    </Prompt>
  )
}

/** For what cannot come back: the name has to be typed first, as it is shown. */
export const ConfirmByNameDialog = ({
  name,
  ...props
}: Omit<
  ComponentProps<typeof ConfirmDialog>,
  "isDangerous" | "isReady" | "children"
> & { name: string }) => {
  const { t } = useTranslation()
  const [typed, setTyped] = useState("")
  const inputId = useId()

  return (
    <ConfirmDialog {...props} isDangerous isReady={asShown(typed) === name}>
      <div className="flex flex-col gap-y-1">
        <Label htmlFor={inputId} size="small" weight="plus">
          {t("storefrontStudio.dialog.typeToConfirm", { name })}
        </Label>
        <Input
          id={inputId}
          autoFocus
          autoComplete="off"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
    </ConfirmDialog>
  )
}
