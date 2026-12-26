import { Button, Prompt } from "@medusajs/ui"
import { useState } from "react"

/**
 * Asks before something is lost that is only on this screen. A change on the
 * server is asked for with `ConfirmDialog`. Afterwards the keyboard is where it
 * was, unless that is gone.
 */
export const AskPrompt = ({
  title,
  text,
  cancel,
  action,
  focusAfter,
  onCancel,
  onConfirm,
}: {
  title: string
  text: string
  /** The label of the button that changes nothing. */
  cancel: string
  /** The label of the button that goes on. */
  action: string
  /** Where the keyboard goes instead, such as when a menu asked, which is gone. */
  focusAfter?: () => HTMLElement | null
  onCancel: () => void
  onConfirm: () => void
}) => {
  const [focused] = useState(() => document.activeElement)

  return (
    <Prompt open onOpenChange={onCancel}>
      <Prompt.Content
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = focusAfter ? focusAfter() : focused
          if (target instanceof HTMLElement) {
            target.focus()
          }
        }}
      >
        <Prompt.Header>
          <Prompt.Title>{title}</Prompt.Title>
          <Prompt.Description>{text}</Prompt.Description>
        </Prompt.Header>
        <Prompt.Footer>
          <Prompt.Cancel type="button">{cancel}</Prompt.Cancel>
          <Button
            type="button"
            size="small"
            variant="danger"
            onClick={onConfirm}
          >
            {action}
          </Button>
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  )
}
