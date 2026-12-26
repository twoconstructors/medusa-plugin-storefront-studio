import { Button, Prompt } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useRefresh } from "../lib/entries"
import { useErrorText } from "../lib/use-error-text"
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
  change,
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
  change: () => Promise<unknown>
  onDone: () => void
  children?: ReactNode
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const refresh = useRefresh()
  const { mutate, isPending, error } = useMutation({
    mutationFn: change,
    // Also after an error, which can mean that the list is out of date.
    onSettled: refresh,
    networkMode: "always",
  })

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
              {error && <Failure>{errorText(error)}</Failure>}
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
